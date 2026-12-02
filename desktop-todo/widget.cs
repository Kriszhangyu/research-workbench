using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Timer = System.Windows.Forms.Timer;

namespace ResearchWorkbench
{
    internal sealed class TodoDock : ApplicationContext
    {
        private const string Official = "https://kriszhangyu.github.io/research-workbench/#todo";
        private readonly TodoService service;
        private readonly DockLayout layout;
        private readonly DockTab[] tabs;
        private readonly TodoPanel panel = new TodoPanel();
        private readonly Icon todoIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        private readonly NotifyIcon tray = new NotifyIcon { Text = "科研工作台 Todo" };
        private readonly ContextMenuStrip menu = new ContextMenuStrip();
        private readonly Timer poll = new Timer { Interval = 5000 };
        private readonly Timer intent = new Timer { Interval = 55 };
        private readonly Timer animation = new Timer { Interval = 15 };
        private readonly Stopwatch time = Stopwatch.StartNew();
        private readonly Queue<TodoTask> notices = new Queue<TodoTask>();
        private readonly ToolStripItem visibility;
        private readonly ToolStripMenuItem reminders;
        private Snapshot snapshot;
        private string rawState;
        private int selected = -1, candidate = -1, suppress = -1, dialogDepth;
        private long enteredAt, leftAt, nextNotice, animationStarted;
        private bool pinned, openedByClick, dragging, unavailable, polling, applying;
        private Point from, target;
        private double fromOpacity, targetOpacity;
        private int animationDuration, animationFrames, dockEdge;
        private bool dockOnLeft, testing;
        private Rectangle lastArea;

        internal TodoDock(TodoService service, string state)
        {
            this.service = service;
            layout = new DockLayout(service.Home);
            rawState = state;
            snapshot = TodoService.Parse<Snapshot>(state);
            tabs = Enumerable.Range(0, 4).Select(i => new DockTab(i)).ToArray();
            foreach (DockTab tab in tabs)
            {
                tab.Entered += () => { if (!testing && !intent.Enabled) intent.Start(); };
                tab.Chosen += index => { if (selected == index && openedByClick) Close(index); else Open(index, true); };
                tab.DragBegan += () => { dragging = true; Close(); };
                tab.Dropped += MoveTab;
                tab.ContextMenuStrip = menu;
            }
            visibility = menu.Items.Add("隐藏四个标签", null, async (sender, e) => await ToggleHidden());
            menu.Items.Add("标签不透明度…", null, async (sender, e) => await OpacityDialog());
            reminders = (ToolStripMenuItem)menu.Items.Add("截止前 30 分钟提醒", null, async (sender, e) => await Apply("/preferences", new { reminders = !snapshot.preferences.reminders }));
            menu.Items.Add("复制本机配对码", null, (sender, e) => { try { Clipboard.SetText(service.Token); } catch (Exception error) { Alert(error.Message); } });
            menu.Items.Add("WorkBuddy 待确认草稿", null, async (sender, e) => await ReviewDraft());
            menu.Items.Add("打开原科研工作台", null, (sender, e) => OpenWeb());
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("退出桌面 Todo", null, (sender, e) => ExitThread());
            tray.Icon = todoIcon;
            panel.Icon = todoIcon;
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += async (sender, e) => await ToggleHidden();
            tray.BalloonTipClicked += (sender, e) => OpenWeb();
            panel.OpenWeb.Click += (sender, e) => OpenWeb();
            panel.ClosePanel.Click += (sender, e) => Close(selected);
            panel.KeyDown += (sender, e) => { if (e.KeyCode == Keys.Escape) { Close(selected); e.SuppressKeyPress = true; } };
            panel.List.MouseClick += async (sender, e) =>
            {
                int row = panel.List.IndexFromPoint(e.Location);
                if (e.Button == MouseButtons.Left && row >= 0) await ShowTask((TodoTask)panel.List.Items[row]);
            };
            panel.List.KeyDown += async (sender, e) =>
            {
                if (e.KeyCode != Keys.Enter || SelectedTask == null) return;
                e.SuppressKeyPress = true;
                await ShowTask(SelectedTask);
            };
            panel.Pin.Click += (sender, e) => { pinned = !pinned; panel.SetPin(pinned); };
            panel.AddTask.Click += async (sender, e) => await AddTask();
            panel.Complete.Click += async (sender, e) => { var task = SelectedTask; if (task != null) await Apply("/queue", new { kind = "complete", task = task.id }); };
            panel.Progress.Click += async (sender, e) => await SetProgress();
            panel.Remind.Click += async (sender, e) => { var task = SelectedTask; if (task != null) await Apply("/queue", new { kind = "remind", task = task.id, value = !task.remind }); };
            poll.Tick += async (sender, e) => await Poll();
            intent.Tick += (sender, e) => UpdateIntent();
            animation.Tick += (sender, e) => AnimateFrame();
            PlaceTabs();
            Refresh();
        }

        internal void Start() { tray.Visible = true; poll.Start(); }
        internal static bool IsOpen(TodoTask task) { return string.IsNullOrEmpty(task.completed) && !task.pendingComplete; }
        private TodoTask SelectedTask { get { return panel.List.SelectedItem as TodoTask; } }

        private void PlaceTabs()
        {
            lastArea = Screen.PrimaryScreen.WorkingArea;
            var positions = layout.Place(lastArea, DockTab.TabSize);
            for (int i = 0; i < tabs.Length; i++) tabs[i].Bounds = positions[i];
        }

        private void MoveTab(int index, Point cursor)
        {
            try
            {
                var area = Screen.PrimaryScreen.WorkingArea;
                bool left = cursor.X < area.Left + area.Width / 2;
                var occupied = tabs.Where((tab, number) => number != index).Select(tab => tab.Bounds).ToArray();
                int top = layout.FindFreeTop(tabs[index].Top, left, area, DockTab.TabSize, occupied);
                layout.Remember(index, left, top, area, DockTab.TabSize);
            }
            catch (Exception error) { Alert(error.Message); }
            finally { dragging = false; suppress = index; PlaceTabs(); }
        }

        private void UpdateTabs()
        {
            for (int i = 0; i < tabs.Length; i++)
            {
                int index = i;
                int count = snapshot.tasks.Count(task => task.quadrant == Visual.Keys[index] && IsOpen(task));
                tabs[i].Display(count, selected == i);
            }
        }

        private void Refresh()
        {
            if (Screen.PrimaryScreen.WorkingArea != lastArea && !dragging)
            {
                PlaceTabs();
                if (selected >= 0) { animation.Stop(); panel.Location = PanelPosition(selected); SetDockEdge(selected); panel.ClipAtDock(dockEdge, dockOnLeft); panel.Opacity = 1; }
            }
            visibility.Text = snapshot.preferences.hidden ? "显示四个标签" : "隐藏四个标签";
            reminders.Checked = snapshot.preferences.reminders;
            if (snapshot.preferences.hidden)
            {
                Close();
                foreach (DockTab tab in tabs) tab.Hide();
            }
            else
            {
                foreach (DockTab tab in tabs)
                {
                    if (dialogDepth == 0) tab.Opacity = snapshot.preferences.opacity / 100.0;
                    if (!tab.Visible) tab.Show();
                }
            }
            UpdateTabs();
            if (selected >= 0) panel.UpdateContent(snapshot, selected, pinned, unavailable);
        }

        private void UpdateIntent()
        {
            if (dragging || dialogDepth > 0 || menu.Visible) return;
            var mouse = Cursor.Position;
            int hit = Array.FindIndex(tabs, tab => tab.Visible && tab.Bounds.Contains(mouse));
            long now = time.ElapsedMilliseconds;
            if (suppress >= 0 && hit != suppress) suppress = -1;
            if (hit != candidate) { candidate = hit; enteredAt = now; }
            if (hit >= 0 && hit != suppress && hit != selected && !pinned && now - enteredAt >= 175)
            {
                Open(hit, false);
                return;
            }
            if (selected < 0)
            {
                if (hit < 0) intent.Stop();
                return;
            }
            bool overDock = hit >= 0 || Rectangle.Inflate(panel.Bounds, 12, 7).Contains(mouse);
            if (overDock || pinned || (openedByClick && panel.ContainsFocus)) { leftAt = 0; return; }
            if (leftAt == 0) leftAt = now;
            else if (now - leftAt > 310) Close();
        }

        private Point PanelPosition(int index)
        {
            var tab = tabs[index];
            bool left = layout.Spots[index].left;
            int x = left ? tab.Right + Visual.Px(11) : tab.Left - panel.Width - Visual.Px(11);
            int y = Math.Max(lastArea.Top + 4, Math.Min(tab.Top - Visual.Px(27), lastArea.Bottom - panel.Height - 4));
            return new Point(x, y);
        }

        private void Open(int index, bool click)
        {
            bool moveAcross = selected >= 0 && layout.Spots[selected].left != layout.Spots[index].left;
            if (selected != index) openedByClick = false;
            openedByClick |= click;
            selected = index;
            leftAt = 0;
            bool showing = panel.Visible;
            double startOpacity = showing ? panel.Opacity : .16;
            panel.UpdateContent(snapshot, index, pinned, unavailable);
            Point end = PanelPosition(index);
            SetDockEdge(index);
            if (!showing || moveAcross || Math.Abs(end.X - panel.Left) > 32)
            {
                panel.Location = new Point(end.X + (dockOnLeft ? -Visual.Px(29) : Visual.Px(29)), end.Y);
                panel.Opacity = startOpacity = .16;
                panel.ClipAtDock(dockEdge, dockOnLeft);
                if (!showing) panel.Show();
            }
            else if (panel.Location == end && startOpacity >= .99) startOpacity = .86;
            Animate(end, startOpacity, 1, showing && !moveAcross ? 165 : 215);
            if (click) panel.Activate();
            UpdateTabs();
            intent.Start();
        }

        private void Close(int suppressTab = -1)
        {
            if (selected < 0) return;
            suppress = suppressTab;
            int index = selected;
            selected = -1;
            pinned = openedByClick = false;
            var pos = PanelPosition(index);
            Animate(new Point(pos.X + (dockOnLeft ? -Visual.Px(29) : Visual.Px(29)), panel.Top), panel.Opacity, 0, 175);
            UpdateTabs();
        }

        private void SetDockEdge(int index)
        {
            dockOnLeft = layout.Spots[index].left;
            dockEdge = dockOnLeft ? tabs[index].Right + Visual.Px(2) : tabs[index].Left - Visual.Px(2);
        }

        private void Animate(Point destination, double opacityStart, double opacityEnd, int duration)
        {
            from = panel.Location;
            target = destination;
            fromOpacity = opacityStart;
            targetOpacity = opacityEnd;
            animationDuration = SystemInformation.IsMenuAnimationEnabled ? duration : 1;
            animationFrames = 0;
            animationStarted = time.ElapsedMilliseconds;
            animation.Start();
        }

        private void AnimateFrame()
        {
            double fraction = Math.Min(1, (time.ElapsedMilliseconds - animationStarted) / (double)animationDuration);
            double eased = targetOpacity == 0 ? fraction * fraction * (2 - fraction) : 1 - Math.Pow(1 - fraction, 3);
            panel.Location = new Point((int)Math.Round(from.X + (target.X - from.X) * eased), (int)Math.Round(from.Y + (target.Y - from.Y) * eased));
            panel.ClipAtDock(dockEdge, dockOnLeft);
            panel.Opacity = fromOpacity + (targetOpacity - fromOpacity) * eased;
            animationFrames++;
            if (fraction < 1) return;
            animation.Stop();
            if (targetOpacity == 0) panel.Hide();
        }

        private void ReadState(string latest)
        {
            if (!unavailable && rawState == latest) return;
            snapshot = TodoService.Parse<Snapshot>(latest);
            rawState = latest;
            unavailable = false;
            Refresh();
        }

        private async Task Poll()
        {
            if (polling || applying) return;
            polling = true;
            try
            {
                string latest = await Task.Run(() => service.Request("/state"));
                if (applying) return;
                ReadState(latest);
                if (!dragging && Screen.PrimaryScreen.WorkingArea != lastArea) Refresh();
                if (snapshot.preferences.reminders && snapshot.linked)
                {
                    string result = await Task.Run(() => service.Request("/notices", new { }));
                    foreach (TodoTask notice in TodoService.Parse<NoticeBatch>(result).notices) notices.Enqueue(notice);
                }
                if (notices.Count > 0 && time.ElapsedMilliseconds >= nextNotice)
                {
                    var due = notices.Dequeue();
                    if (snapshot.preferences.reminders && snapshot.tasks.Any(task => task.id == due.id && task.endAt == due.endAt && task.remind && IsOpen(task)))
                    {
                        tray.ShowBalloonTip(6500, "Todo 即将截止", due.title + "  ·  " + due.endAt.Replace('T', ' '), ToolTipIcon.Warning);
                        nextNotice = time.ElapsedMilliseconds + 8000;
                    }
                }
            }
            catch { if (!unavailable) { unavailable = true; Refresh(); } }
            finally { polling = false; }
        }

        private async Task Apply(string path, object payload)
        {
            if (applying) return;
            applying = true;
            try
            {
                string latest = await Task.Run(() => { service.Request(path, payload); return service.Request("/state"); });
                ReadState(latest);
            }
            catch (Exception error) { Alert(error.Message); }
            finally { applying = false; }
        }

        private Task ToggleHidden() { return Apply("/preferences", new { hidden = !snapshot.preferences.hidden }); }
        private void OpenWeb() { try { Process.Start(Official); } catch (Exception error) { Alert(error.Message); } }

        private DialogResult ShowDialog(Form dialog)
        {
            dialogDepth++;
            try { return dialog.ShowDialog(); }
            finally { dialogDepth--; }
        }

        private async Task ShowTask(TodoTask task)
        {
            if (selected < 0 || dialogDepth > 0) return;
            dialogDepth++;
            try
            {
                using (var detail = new TaskDetail(task, selected, snapshot.linked && !unavailable))
                {
                    detail.Icon = todoIcon;
                    if (detail.ShowDialog(panel) != DialogResult.Retry) return;
                }
                using (var editor = new TaskEditor(task))
                {
                    editor.Icon = todoIcon;
                    if (editor.ShowDialog(panel) == DialogResult.OK && editor.Changes.Count > 0)
                        await Apply("/queue", new { kind = "edit", task = task.id, fields = editor.Changes });
                }
            }
            finally { dialogDepth--; }
        }

        private void Alert(string message)
        {
            dialogDepth++;
            try { MessageBox.Show(message, "科研工作台 Todo", MessageBoxButtons.OK, MessageBoxIcon.Information); }
            finally { dialogDepth--; }
        }

        private async Task AddTask()
        {
            int quadrant = selected;
            if (quadrant < 0) return;
            using (var dialog = new ValueDialog("新增待办", "确定", false, 0))
            {
                if (ShowDialog(dialog) == DialogResult.OK && !string.IsNullOrWhiteSpace(dialog.TextEntry))
                    await Apply("/queue", new { kind = "add", fields = new { title = dialog.TextEntry.Trim(), quadrant = Visual.Keys[quadrant] } });
            }
        }

        private async Task SetProgress()
        {
            var task = SelectedTask;
            if (task == null) return;
            using (var dialog = new ValueDialog("更新进度（%）", "确定", true, task.progress))
            {
                if (ShowDialog(dialog) == DialogResult.OK) await Apply("/queue", new { kind = "progress", task = task.id, value = dialog.Number });
            }
        }

        private async Task OpacityDialog()
        {
            using (var dialog = new ValueDialog("标签不透明度（%）", "保存", true, snapshot.preferences.opacity, true))
            {
                dialog.Preview += value => { foreach (DockTab tab in tabs) tab.Opacity = value / 100.0; };
                if (ShowDialog(dialog) == DialogResult.OK) await Apply("/preferences", new { opacity = dialog.Number });
            }
            foreach (DockTab tab in tabs) tab.Opacity = snapshot.preferences.opacity / 100.0;
        }

        private async Task ReviewDraft()
        {
            var draft = snapshot.drafts.FirstOrDefault();
            if (draft == null) { Alert("暂无待确认草稿。"); return; }
            string label = Visual.Labels[Array.IndexOf(Visual.Keys, draft.fields.quadrant)];
            DialogResult result;
            dialogDepth++;
            try
            {
                result = MessageBox.Show(draft.fields.title + "\n" + label + "\n截止：" + draft.fields.endAt + "\n" + draft.fields.note + "\n\n是否将这条草稿加入待办？", "WorkBuddy 草稿", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
            }
            finally { dialogDepth--; }
            if (result != DialogResult.Cancel) await Apply("/resolve-draft", new { id = draft.id, accept = result == DialogResult.Yes });
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                poll.Dispose(); intent.Dispose(); animation.Dispose();
                tray.Visible = false; tray.Dispose(); menu.Dispose();
                foreach (DockTab tab in tabs) tab.Dispose();
                panel.Dispose();
                todoIcon.Dispose();
            }
            base.Dispose(disposing);
        }

        internal void Verify(string report)
        {
            testing = true;
            snapshot = new Snapshot { linked = true, drafts = new Draft[0], preferences = snapshot.preferences, tasks = new[] {
                new TodoTask { id="test-1", title="核对本周项目进度并把本轮研究的所有修改逐项整理成一份能够复核的清单", note="第一项：复查数据。\n第二项：核实图表与正文。", startAt="2026-12-08T08:00", quadrant=Visual.Keys[0], endAt="2026-12-09T16:00", priority=4, progress=65, showProgress=true, remind=true },
                new TodoTask { id="test-2", title="整理会议记录", quadrant=Visual.Keys[0], priority=2 }
            }};
            Refresh();
            Open(0, true);
            WaitForAnimation();
            if (panel.Opacity != 1 || !panel.Visible || panel.List.Items.Count != 2 || animationFrames == 0) throw new InvalidOperationException("Panel open: opacity=" + panel.Opacity + " visible=" + panel.Visible + " rows=" + panel.List.Items.Count + " frames=" + animationFrames);
            panel.List.SelectedIndex = 0;
            SavePreview(Path.ChangeExtension(report, ".png"));
            var task = (TodoTask)panel.List.SelectedItem;
            using (var detail = new TaskDetail(task, 0))
            {
                if (!detail.FullText.StartsWith(task.title) || !detail.FullText.Contains(task.note) || !detail.FullText.Contains("2026-12-08 08:00"))
                    throw new InvalidOperationException("Task detail truncated title, notes or dates.");
                detail.Show(panel);
                using (var preview = new Bitmap(detail.Width, detail.Height))
                {
                    detail.DrawToBitmap(preview, detail.ClientRectangle);
                    preview.Save(Path.Combine(Path.GetDirectoryName(report), "detail.png"));
                }
            }
            using (var editor = new TaskEditor(task))
            {
                editor.Show(panel);
                using (var preview = new Bitmap(editor.Width, editor.Height))
                {
                    editor.DrawToBitmap(preview, editor.ClientRectangle);
                    preview.Save(Path.Combine(Path.GetDirectoryName(report), "edit.png"));
                }
            }
            Open(1, true);
            WaitForAnimation();
            if (selected != 1 || panel.List.Items.Count != 0) throw new InvalidOperationException("象限切换测试失败。");
            Close();
            WaitForAnimation();
            if (panel.Visible || animation.Enabled || animationFrames == 0) throw new InvalidOperationException("收起动画测试失败。");
            var initial = tabs.Select(tab => tab.Bounds).ToArray();
            tabs[1].Top = lastArea.Top + 30;
            MoveTab(1, new Point(lastArea.Left + 1, lastArea.Top + 30));
            if (!new DockLayout(service.Home).Spots[1].left || tabs[1].Left != lastArea.Left || Enumerable.Range(0, 4).Any(i => i != 1 && tabs[i].Bounds != initial[i]))
                throw new InvalidOperationException("Independent docking: area=" + lastArea + " saved=" + new DockLayout(service.Home).Spots[1].left + " initial=" + string.Join(";", initial.Select(rect => rect.ToString())) + " moved=" + string.Join(";", tabs.Select(tab => tab.Bounds.ToString())));
            snapshot.preferences.hidden = true;
            Refresh();
            if (tabs.Any(tab => tab.Visible)) throw new InvalidOperationException("标签隐藏测试失败。");
            snapshot.preferences.hidden = false;
            snapshot.preferences.opacity = 55;
            Refresh();
            if (tabs.Any(tab => !tab.Visible || Math.Abs(tab.Opacity - .55) > .02)) throw new InvalidOperationException("标签恢复和透明度测试失败。");
            File.WriteAllText(report, "PASS: DPI " + (Visual.Scale * 96) + " native windows, full task details, open/switch/collapse, independent docking, persisted placement, hide/restore and opacity.");
        }

        private void SavePreview(string output)
        {
            using (var preview = new Bitmap(panel.Width + DockTab.TabSize.Width + Visual.Px(29), panel.Height + Visual.Px(20)))
            using (var graphics = Graphics.FromImage(preview))
            {
                graphics.Clear(Color.FromArgb(222, 230, 245));
                CopyPreview(panel, graphics, new Point(Visual.Px(10), Visual.Px(10)), Visual.Px(24));
                for (int i = 0; i < tabs.Length; i++) CopyPreview(tabs[i], graphics, new Point(panel.Width + Visual.Px(19), Visual.Px(32 + i * 47)), Visual.Px(12));
                preview.Save(output);
            }
        }

        private static void CopyPreview(Form form, Graphics graphics, Point position, int radius)
        {
            using (var image = new Bitmap(form.Width, form.Height))
            using (var shape = Visual.Rounded(new Rectangle(position, form.Size), radius))
            {
                form.DrawToBitmap(image, form.ClientRectangle);
                graphics.SetClip(shape);
                graphics.DrawImageUnscaled(image, position);
                graphics.ResetClip();
            }
        }

        private void WaitForAnimation()
        {
            intent.Stop();
            var duration = Stopwatch.StartNew();
            while (animation.Enabled && duration.ElapsedMilliseconds < 2000)
            {
                Application.DoEvents();
                Thread.Sleep(12);
            }
        }
    }

    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            bool test = args.Length == 3;
            try
            {
                Visual.Initialize(test ? Environment.GetEnvironmentVariable("WORKBENCH_TODO_TEST_DPI") : null);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var service = new TodoService())
                using (var mutex = new Mutex(false, "Local\\ResearchWorkbenchTodo-" + service.Port))
                {
                    bool acquired;
                    try { acquired = mutex.WaitOne(0); }
                    catch (AbandonedMutexException) { acquired = true; }
                    if (!acquired) return 0;
                    try
                    {
                        var state = service.Start(args[0], args[1]);
                        using (var dock = new TodoDock(service, state))
                        {
                            if (test) dock.Verify(args[2]);
                            else { dock.Start(); Application.Run(dock); }
                        }
                    }
                    finally { mutex.ReleaseMutex(); }
                }
                return 0;
            }
            catch (Exception error)
            {
                if (test) File.WriteAllText(args[2], error.ToString());
                else MessageBox.Show(error.Message, "科研工作台 Todo", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
    }
}

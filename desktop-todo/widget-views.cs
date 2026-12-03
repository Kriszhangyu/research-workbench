using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Windows.Forms;

namespace ResearchWorkbench
{
    internal sealed class DockTab : Form
    {
        internal static Size TabSize { get { return Visual.Size(123, 36); } }
        private readonly Font font = Visual.Font(13);
        private readonly ToolTip tooltip;
        private readonly int index;
        private int count;
        private bool active, hovered, tracking, dragging;
        private Point mouseDown, initialLocation;
        internal event Action Entered;
        internal event Action<int> Chosen;
        internal event Action DragBegan;
        internal event Action<int, Point> Dropped;
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get { var parameters = base.CreateParams; parameters.ExStyle |= 0x08000000; return parameters; }
        }

        internal DockTab(int index)
        {
            this.index = index;
            Text = "Todo · " + Visual.Labels[index];
            StartPosition = FormStartPosition.Manual;
            FormBorderStyle = FormBorderStyle.None;
            AutoScaleMode = AutoScaleMode.None;
            MinimumSize = MaximumSize = TabSize;
            ClientSize = TabSize;
            ShowInTaskbar = false;
            TopMost = true;
            DoubleBuffered = true;
            Cursor = Cursors.Hand;
            BackColor = Visual.White;
            AccessibleName = Visual.Labels[index];
            Visual.Clip(this, 12);
            tooltip = new ToolTip { InitialDelay = 950 };
            tooltip.SetToolTip(this, Visual.Labels[index] + " · 可拖动到屏幕两侧");
        }

        internal void Display(int newCount, bool isActive)
        {
            if (count == newCount && active == isActive) return;
            count = newCount;
            active = isActive;
            AccessibleDescription = count + " 条待办";
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var accent = Visual.Accent[index];
            using (var body = Visual.Rounded(new Rectangle(0, 0, Width - 1, Height - 1), Visual.Px(12)))
            using (var brush = new SolidBrush(active || hovered ? Visual.Tint[index] : Visual.White))
            using (var outline = new Pen(active ? accent : Visual.Line))
            {
                e.Graphics.FillPath(brush, body);
                e.Graphics.DrawPath(outline, body);
            }
            Visual.Fill(e.Graphics, Visual.Rect(9, 14, 6, 8), Visual.Px(3), accent);
            Visual.Text(e.Graphics, Visual.Labels[index], font, Visual.Rect(19, 0, 87, 36), active ? accent : Visual.Ink);
            if (count > 0)
                Visual.Text(e.Graphics, count > 9 ? "9+" : count.ToString(), font, Visual.Rect(104, 0, 17, 36), accent, StringAlignment.Center);
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            hovered = true; Invalidate();
            if (Entered != null) Entered();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            hovered = false; Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            tracking = true;
            mouseDown = Cursor.Position;
            initialLocation = Location;
            Capture = true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (!tracking) return;
            Point cursor = Cursor.Position;
            int dx = cursor.X - mouseDown.X, dy = cursor.Y - mouseDown.Y;
            if (!dragging && (Math.Abs(dx) >= Visual.Px(6) || Math.Abs(dy) >= Visual.Px(6)))
            {
                dragging = true;
                Cursor = Cursors.SizeAll;
                if (DragBegan != null) DragBegan();
            }
            if (!dragging) return;
            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            Location = new Point(Math.Max(area.Left, Math.Min(area.Right - Width, initialLocation.X + dx)),
                Math.Max(area.Top, Math.Min(area.Bottom - Height, initialLocation.Y + dy)));
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (!tracking || e.Button != MouseButtons.Left) return;
            bool click = !dragging && ClientRectangle.Contains(e.Location);
            FinishDrag();
            if (click && Chosen != null) Chosen(index);
        }

        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            base.OnMouseCaptureChanged(e);
            if (tracking && !Capture) FinishDrag();
        }

        private void FinishDrag()
        {
            bool moved = dragging;
            tracking = dragging = false;
            Capture = false;
            Cursor = Cursors.Hand;
            if (moved && Dropped != null) Dropped(index, Cursor.Position);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { font.Dispose(); tooltip.Dispose(); }
            base.Dispose(disposing);
        }
    }

    internal sealed class TodoList : ListBox
    {
        private readonly Font title = Visual.Font(15, FontStyle.Regular);
        private readonly Font caption = Visual.Font(11);
        internal int Quadrant;
        internal TodoList()
        {
            BorderStyle = BorderStyle.None; BackColor = Visual.Canvas;
            DrawMode = DrawMode.OwnerDrawFixed; ItemHeight = Math.Min(255, Visual.Px(93)); IntegralHeight = false;
            AccessibleName = "四象限待办列表";
            AccessibleDescription = "点击任务或按 Enter 查看完整详情。";
        }

        protected override void OnDrawItem(DrawItemEventArgs e)
        {
            if (e.Index < 0 || e.Index >= Items.Count) return;
            var task = (TodoTask)Items[e.Index];
            bool selected = (e.State & DrawItemState.Selected) != 0;
            var accent = Visual.Accent[Quadrant];
            var row = Rectangle.Inflate(e.Bounds, -Visual.Px(1), -Visual.Px(4));
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (var background = new SolidBrush(Visual.Canvas)) e.Graphics.FillRectangle(background, e.Bounds);
            using (var path = Visual.Rounded(row, Visual.Px(11)))
            using (var fill = new SolidBrush(selected ? Visual.Tint[Quadrant] : Visual.White))
            using (var line = new Pen(selected ? Color.FromArgb((3 * 255 + accent.R) / 4, (3 * 255 + accent.G) / 4, (3 * 255 + accent.B) / 4) : Visual.Line))
            {
                e.Graphics.FillPath(fill, path);
                e.Graphics.DrawPath(line, path);
            }
            Visual.Fill(e.Graphics, Within(row, 13, 17, 6, 6), Visual.Px(3), accent);
            Visual.Text(e.Graphics, task.title, title, Within(row, 27, 10, 0, 39, 58), Visual.Ink, wrap: true);
            using (var chevron = new Pen(Visual.Muted, 1.35f * Visual.Scale) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                e.Graphics.DrawLines(chevron, new[] { new Point(row.Right - Visual.Px(19), row.Y + Visual.Px(16)), new Point(row.Right - Visual.Px(15), row.Y + Visual.Px(20)), new Point(row.Right - Visual.Px(19), row.Y + Visual.Px(24)) });
            int value = Math.Max(0, Math.Min(100, task.progress));
            var due = string.IsNullOrEmpty(task.endAt) ? "未设置截止时间" : "截止 " + task.endAt.Replace('T', ' ');
            string stars = new string('★', Math.Max(0, Math.Min(5, task.priority)));
            Visual.Text(e.Graphics, due, caption, Within(row, 27, 49, 0, 15, 103), Visual.Muted);
            Visual.Text(e.Graphics, stars, caption, Within(row, -72, 49, 58, 15), accent, StringAlignment.Far);
            if (!task.showProgress) return;
            var track = Within(row, 27, 73, 0, 4, 83);
            Visual.Fill(e.Graphics, track, Visual.Px(2), Visual.Line);
            if (value > 0) Visual.Fill(e.Graphics, new Rectangle(track.X, track.Y, Math.Max(Visual.Px(2), track.Width * value / 100), track.Height), Visual.Px(2), accent);
            Visual.Text(e.Graphics, value + "%", caption, Within(row, -54, 66, 40, 17), Visual.Muted, StringAlignment.Far);
        }

        private static Rectangle Within(Rectangle row, int x, int y, int width, int height, int inset = 0)
        {
            int left = (x < 0 ? row.Right : row.Left) + Visual.Px(x);
            return new Rectangle(left, row.Top + Visual.Px(y), inset > 0 ? row.Width - Visual.Px(inset) : Visual.Px(width), Visual.Px(height));
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { title.Dispose(); caption.Dispose(); }
            base.Dispose(disposing);
        }
    }

    internal sealed class TodoPanel : Form
    {
        internal readonly TodoList List = new TodoList();
        internal readonly Button AddTask, Remind, ClosePanel, OpenWeb;
        private readonly Label caption, header, connection, empty;
        private readonly Font headingFont = Visual.Font(22, FontStyle.Bold);
        private readonly Font bodyFont = Visual.Font(12);
        private readonly Font buttonFont = Visual.Font(13);
        private bool available;
        private Rectangle clip;
        protected override bool ShowWithoutActivation { get { return true; } }

        internal TodoPanel()
        {
            Text = "科研工作台 Todo";
            StartPosition = FormStartPosition.Manual; FormBorderStyle = FormBorderStyle.None;
            AutoScaleMode = AutoScaleMode.None; ClientSize = Visual.Size(392, 428); ShowInTaskbar = false; TopMost = true;
            BackColor = Visual.Canvas; DoubleBuffered = true; KeyPreview = true;
            Visual.Clip(this, 24);
            caption = LabelAt(Visual.Rect(22, 15, 195, 23), bodyFont, Visual.Muted);
            header = LabelAt(Visual.Rect(22, 37, 260, 36), headingFont, Visual.Ink);
            connection = LabelAt(Visual.Rect(22, 395, 224, 22), bodyFont, Visual.Muted);
            empty = LabelAt(Visual.Rect(22, 136, 348, 100), bodyFont, Visual.Muted);
            empty.TextAlign = ContentAlignment.MiddleCenter;
            List.Bounds = Visual.Rect(20, 84, 352, 250);
            ClosePanel = ButtonAt("×", 342, 15, 30, 27);
            ClosePanel.AccessibleName = "收起清单";
            AddTask = ButtonAt("＋ 新增任务", 20, 347, 137, 34);
            Remind = ButtonAt("开启提醒", 166, 347, 206, 34);
            OpenWeb = ButtonAt("打开网页 ↗", 277, 392, 95, 25);
            Controls.AddRange(new Control[] { caption, header, connection, List, empty, ClosePanel, AddTask, Remind, OpenWeb });
            List.SelectedIndexChanged += (sender, e) => UpdateActions();
        }

        private Label LabelAt(Rectangle bounds, Font font, Color color)
        {
            return new Label { Bounds = bounds, Font = font, ForeColor = color, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true };
        }

        private Button ButtonAt(string text, int x, int y, int width, int height)
        {
            var button = new Button { Text = text, Bounds = Visual.Rect(x, y, width, height), Font = buttonFont,
                FlatStyle = FlatStyle.Flat, ForeColor = Visual.Ink, BackColor = Visual.White, Cursor = Cursors.Hand };
            button.FlatAppearance.BorderSize = 0;
            button.FlatAppearance.MouseOverBackColor = Color.FromArgb(231, 237, 247);
            Visual.Clip(button, 10);
            return button;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (var border = Visual.Rounded(new Rectangle(0, 0, Width - 1, Height - 1), Visual.Px(24)))
            using (var line = new Pen(Visual.Line))
            {
                e.Graphics.DrawPath(line, border);
                e.Graphics.DrawLine(line, Visual.Px(19), Visual.Px(75), Width - Visual.Px(19), Visual.Px(75));
            }
        }

        internal void ClipAtDock(int edge, bool left)
        {
            int crossing = Math.Max(0, left ? edge - Left : Right - edge);
            Rectangle visible = left ? new Rectangle(crossing, 0, Width - crossing, Height) : new Rectangle(0, 0, Width - crossing, Height);
            if (clip == visible) return;
            clip = visible;
            Region previous = Region;
            using (var shape = Visual.Rounded(ClientRectangle, Visual.Px(24)))
            {
                var next = new Region(shape);
                next.Intersect(visible);
                Region = next;
            }
            if (previous != null) previous.Dispose();
        }

        internal void UpdateContent(Snapshot data, int selected, bool unavailable)
        {
            var tasks = data.tasks.Where(task => task.quadrant == Visual.Keys[selected] && TodoDock.IsOpen(task))
                .OrderByDescending(task => task.priority).ThenBy(task => string.IsNullOrEmpty(task.endAt) ? "9999" : task.endAt).ToArray();
            string selectedId = List.Quadrant == selected && List.SelectedItem != null ? ((TodoTask)List.SelectedItem).id : null;
            int scroll = List.Quadrant == selected ? List.TopIndex : 0;
            caption.Text = "桌面待办  ·  " + tasks.Length + " 条待办";
            header.Text = Visual.Labels[selected]; header.ForeColor = Visual.Ink;
            AddTask.BackColor = Color.FromArgb(231, 240, 255); AddTask.ForeColor = Visual.Blue;
            connection.Text = unavailable ? "本机服务暂不可用" : (!data.linked ? "等待同步个人空间" : (data.pending > 0 ? "待同步 " + data.pending + " 项" : "个人待办已连接"));
            empty.Text = data.linked ? "这个象限暂无待办" : "配对后，在原科研工作台打开个人空间";
            empty.Visible = tasks.Length == 0; List.Visible = tasks.Length > 0; List.Quadrant = selected;
            List.BeginUpdate();
            List.Items.Clear();
            if (tasks.Length > 0)
            {
                List.Items.AddRange(tasks);
                List.SelectedIndex = Array.FindIndex(tasks, task => task.id == selectedId);
                List.TopIndex = Math.Max(0, Math.Min(scroll, List.Items.Count - 1));
            }
            List.EndUpdate();
            available = data.linked && !unavailable;
            UpdateActions();
        }

        private void UpdateActions()
        {
            var task = List.SelectedItem as TodoTask;
            AddTask.Enabled = available;
            Remind.Enabled = available && task != null;
            Remind.Text = task == null ? "开启提醒" : task.remind ? "关闭此任务提醒" : "开启此任务提醒";
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { headingFont.Dispose(); bodyFont.Dispose(); buttonFont.Dispose(); }
            base.Dispose(disposing);
        }
    }
    internal sealed class TaskDetail : Form
    {
        private readonly Font heading = Visual.Font(21, FontStyle.Bold);
        private readonly Font body = Visual.Font(14);
        private readonly Font caption = Visual.Font(12);
        private readonly FlowLayoutPanel content;

        internal TaskDetail(TodoTask task, int quadrant, bool editable = true)
        {
            Text = "待办详情";
            ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.CenterParent;
            FormBorderStyle = FormBorderStyle.None;
            BackColor = Visual.Canvas;
            AutoScaleMode = AutoScaleMode.None; ClientSize = Visual.Size(456, 408);
            Visual.Clip(this, 22);
            var category = new Label { Bounds = Visual.Rect(21, 13, 254, 28), Font = caption, ForeColor = Visual.Accent[quadrant],
                TextAlign = ContentAlignment.MiddleLeft, Text = "待办详情  ·  " + Visual.Labels[quadrant], AutoEllipsis = true };
            var complete = new Button { Bounds = Visual.Rect(338, 13, 56, 28), Font = caption, FlatStyle = FlatStyle.Flat,
                Text = "完成", AccessibleName = "标记任务完成", ForeColor = Visual.Blue, BackColor = Visual.White, DialogResult = DialogResult.Yes, Enabled = editable };
            complete.FlatAppearance.BorderSize = 0;
            Visual.Clip(complete, 9);
            var close = new Button { Bounds = Visual.Rect(401, 13, 32, 28), Font = body, FlatStyle = FlatStyle.Flat,
                Text = "×", AccessibleName = "关闭详情", BackColor = Visual.White, DialogResult = DialogResult.Cancel };
            close.FlatAppearance.BorderSize = 0;
            Visual.Clip(close, 9);
            var card = new Panel { Bounds = Visual.Rect(18, 49, 420, 341), BackColor = Visual.White };
            Visual.Clip(card, 16);
            content = new FlowLayoutPanel { Bounds = Visual.Rect(13, 14, 394, 312), AutoScroll = true, WrapContents = false,
                FlowDirection = FlowDirection.TopDown, BackColor = Visual.White, AccessibleName = "完整标题、时间和备注", TabStop = true };
            Append(task.title, heading, Visual.Ink, 14);
            if (!string.IsNullOrWhiteSpace(task.startAt)) Append("开始  " + task.startAt.Replace('T', ' '), caption, Visual.Muted);
            Append(string.IsNullOrWhiteSpace(task.endAt) ? "未设置截止时间" : "截止  " + task.endAt.Replace('T', ' '), caption, Visual.Muted);
            string stars = new string('★', Math.Max(0, Math.Min(5, task.priority)));
            Append("优先级  " + stars + (task.showProgress ? "     进度  " + task.progress + "%" : ""), caption, Visual.Muted);
            Append(task.remind ? "截止前 30 分钟提醒开启" : "截止提醒已关闭", caption, Visual.Muted);
            if (!string.IsNullOrWhiteSpace(task.note))
            {
                Append("备注", caption, Visual.Muted, 4, 12);
                Append(task.note, body, Visual.Ink);
            }
            card.Controls.Add(content);
            var edit = new Button { Bounds = Visual.Rect(282, 13, 52, 28), Font = caption, FlatStyle = FlatStyle.Flat,
                Text = "编辑", ForeColor = Visual.Blue, BackColor = Visual.White, DialogResult = DialogResult.Retry, Enabled = editable };
            edit.FlatAppearance.BorderSize = 0;
            Visual.Clip(edit, 9);
            Controls.AddRange(new Control[] { category, edit, complete, close, card });
            CancelButton = close;
            Shown += (sender, e) => content.Focus();
            content.MouseEnter += (sender, e) => content.Focus();
        }

        private void Append(string text, Font font, Color color, int after = 6, int before = 0)
        {
            content.Controls.Add(new Label { Text = text, Font = font, ForeColor = color,
                AutoSize = true, MaximumSize = Visual.Size(369, 0), Margin = new Padding(Visual.Px(1), Visual.Px(before), 0, Visual.Px(after)), UseMnemonic = false });
        }

        internal string FullText { get { return string.Join("\n", content.Controls.Cast<Label>().Select(label => label.Text)); } }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) { heading.Dispose(); body.Dispose(); caption.Dispose(); }
        }
    }

    internal sealed class ValueDialog : Form
    {
        private readonly TextBox text;
        private readonly NumericUpDown number;
        private readonly TrackBar slider;
        internal event Action<int> Preview;
        internal string TextEntry { get { return text.Text; } }
        internal int Number { get { return slider == null ? (int)number.Value : slider.Value; } }
        internal ValueDialog(string title, string confirm, bool numeric, int initial, bool opacity = false)
        {
            Text = title; AutoScaleMode = AutoScaleMode.None; ClientSize = Visual.Size(315, 118); TopMost = true; ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterScreen; FormBorderStyle = FormBorderStyle.FixedDialog;
            MinimizeBox = MaximizeBox = false; BackColor = Visual.Canvas;
            if (opacity)
            {
                var amount = new Label { Bounds = Visual.Rect(246, 24, 52, 25), Text = initial + "%", TextAlign = ContentAlignment.MiddleRight };
                slider = new TrackBar { Bounds = Visual.Rect(12, 14, 237, 42), Minimum = 30, Maximum = 100, TickFrequency = 10, Value = initial };
                slider.ValueChanged += (sender, e) => { amount.Text = Number + "%"; if (Preview != null) Preview(Number); };
                Controls.AddRange(new Control[] { slider, amount });
            }
            else if (numeric)
            {
                number = new NumericUpDown { Bounds = Visual.Rect(14, 18, 286, 25), Minimum = 0, Maximum = 100, Value = Math.Max(0, Math.Min(100, initial)) };
                Controls.Add(number);
            }
            else
            {
                text = new TextBox { Bounds = Visual.Rect(14, 18, 286, 25), MaxLength = 120 };
                Controls.Add(text);
            }
            var ok = new Button { Text = confirm, Bounds = Visual.Rect(143, 69, 75, 32), DialogResult = DialogResult.OK };
            var cancel = new Button { Text = "取消", Bounds = Visual.Rect(225, 69, 75, 32), DialogResult = DialogResult.Cancel };
            Controls.AddRange(new Control[] { ok, cancel });
            AcceptButton = ok; CancelButton = cancel;
        }
    }
}

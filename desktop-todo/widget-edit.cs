using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;

namespace ResearchWorkbench
{
    internal sealed class TaskEditor : Form
    {
        private const string Minute = "yyyy-MM-dd'T'HH:mm";
        private readonly TodoTask task;
        private readonly bool creating;
        private readonly Font textFont = Visual.Font(14);
        private readonly Font captionFont = Visual.Font(12);
        private readonly Font headingFont = Visual.Font(20, FontStyle.Bold);
        private readonly TextBox title, note;
        private readonly ComboBox quadrant;
        private readonly NumericUpDown priority, progress;
        private readonly DateTimePicker start, end;
        private readonly CheckBox showProgress, reminder;
        private readonly Panel fields;
        private readonly Label error;
        internal Dictionary<string, object> Changes { get; private set; }

        internal TaskEditor(TodoTask task, bool creating = false)
        {
            this.task = task;
            this.creating = creating;
            Text = creating ? "新增待办" : "编辑待办";
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.CenterParent;
            BackColor = Visual.Canvas;
            Font = textFont;

            var area = Screen.PrimaryScreen.WorkingArea;
            ClientSize = new Size(Math.Min(Visual.Px(560), area.Width - Visual.Px(36)), Math.Min(Visual.Px(720), area.Height - Visual.Px(36)));
            var heading = new Label { Bounds = Visual.Rect(22, 16, 460, 30), Font = headingFont, ForeColor = Visual.Ink, Text = creating ? "安排一项新任务" : "编辑任务" };
            var subtitle = new Label { Bounds = Visual.Rect(23, 48, 480, 20), Font = captionFont, ForeColor = Visual.Muted, Text = "设置象限、时间与进度，保存后同步到 Todo" };
            fields = new Panel { Bounds = Visual.Rect(16, 76, 528, 560), Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right, AutoScroll = true, BackColor = Visual.Canvas };

            int width = 496;
            int half = (width - 12) / 2;
            title = new TextBox { Text = task.title ?? "", MaxLength = 120, BorderStyle = BorderStyle.None, Font = textFont, ForeColor = Visual.Ink };
            note = new TextBox { Text = task.note ?? "", Multiline = true, AcceptsReturn = true, ScrollBars = ScrollBars.Vertical, MaxLength = 2000, BorderStyle = BorderStyle.None, Font = textFont, ForeColor = Visual.Ink };
            quadrant = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, FlatStyle = FlatStyle.Flat, Font = textFont };
            quadrant.Items.AddRange(Visual.Labels);
            quadrant.SelectedIndex = Math.Max(0, Array.IndexOf(Visual.Keys, task.quadrant));
            priority = Number(1, 5, task.priority <= 0 ? 3 : task.priority);
            progress = Number(0, 100, task.progress);
            start = Date(task.startAt, 0);
            end = Date(task.endAt, 1);
            showProgress = new CheckBox { Text = "在任务卡片显示进度条", Checked = task.showProgress, AutoSize = true, Font = textFont, ForeColor = Visual.Ink };
            reminder = new CheckBox { Text = "截止前 30 分钟提醒", Checked = task.remind, AutoSize = true, Font = textFont, ForeColor = Visual.Ink };

            AddField("任务标题", title, new Rectangle(0, 0, width, 74));
            AddField("备注", note, new Rectangle(0, 86, width, 150), 35, 99);
            AddField("所属象限", quadrant, new Rectangle(0, 248, half, 76));
            AddField("优先级（星级）", priority, new Rectangle(half + 12, 248, half, 76));
            AddField("开始时间（北京时间）", start, new Rectangle(0, 336, half, 76));
            AddField("截止时间（北京时间）", end, new Rectangle(half + 12, 336, half, 76));
            AddField("长期任务进度", progress, new Rectangle(0, 424, half, 76));
            AddOption(showProgress, new Rectangle(half + 12, 424, half, 76));
            AddOption(reminder, new Rectangle(0, 512, width, 64));
            fields.AutoScrollMinSize = Visual.Size(width, 590);

            var footer = new Panel { Dock = DockStyle.Bottom, Height = Visual.Px(66), BackColor = Visual.Canvas };
            error = new Label { Bounds = Visual.Rect(18, 7, 295, 45), Font = captionFont, ForeColor = Visual.Accent[0], TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true };
            var cancel = Button("取消", 354, DialogResult.Cancel, false);
            var save = Button("保存任务", 437, DialogResult.None, true);
            save.Width = Visual.Px(98);
            save.Click += (sender, e) => SaveChanges();
            footer.Controls.AddRange(new Control[] { error, cancel, save });
            Controls.AddRange(new Control[] { heading, subtitle, fields, footer });
            CancelButton = cancel;
            AcceptButton = save;
            Shown += (sender, e) => { title.Focus(); title.SelectionStart = title.TextLength; };
        }

        private void AddField(string label, Control editor, Rectangle box, int editorTop = 34, int editorHeight = 30)
        {
            var card = new Panel { Bounds = Visual.Rect(box.X, box.Y, box.Width, box.Height), BackColor = Visual.White };
            Visual.Clip(card, 12);
            card.Controls.Add(new Label { Bounds = Visual.Rect(13, 8, box.Width - 26, 20), Font = captionFont, ForeColor = Visual.Muted, Text = label });
            editor.Bounds = Visual.Rect(13, editorTop, box.Width - 26, editorHeight);
            card.Controls.Add(editor);
            fields.Controls.Add(card);
        }

        private void AddOption(CheckBox option, Rectangle box)
        {
            var card = new Panel { Bounds = Visual.Rect(box.X, box.Y, box.Width, box.Height), BackColor = Visual.White };
            Visual.Clip(card, 12);
            option.Location = new Point(Visual.Px(14), Math.Max(0, (Visual.Px(box.Height) - option.PreferredSize.Height) / 2));
            card.Controls.Add(option);
            fields.Controls.Add(card);
        }

        private NumericUpDown Number(int minimum, int maximum, int value)
        {
            return new NumericUpDown { Minimum = minimum, Maximum = maximum, Value = Math.Max(minimum, Math.Min(maximum, value)), Font = textFont, BorderStyle = BorderStyle.FixedSingle };
        }

        private DateTimePicker Date(string stored, int column)
        {
            var input = new DateTimePicker { Format = DateTimePickerFormat.Custom, CustomFormat = "yyyy-MM-dd  HH:mm", ShowCheckBox = true, Font = Visual.Font(12) };
            DateTime value;
            if (DateTime.TryParseExact(stored, Minute, CultureInfo.InvariantCulture, DateTimeStyles.None, out value) && value >= input.MinDate && value <= input.MaxDate)
            {
                input.Value = value;
                input.Checked = true;
            }
            else
            {
                input.Value = DateTime.Now;
                input.Checked = false;
            }
            return input;
        }

        private static string DateValue(DateTimePicker input)
        {
            return input.Checked ? input.Value.ToString(Minute, CultureInfo.InvariantCulture) : "";
        }

        private Button Button(string text, int x, DialogResult result, bool primary)
        {
            var button = new Button { Bounds = Visual.Rect(x, 13, primary ? 98 : 72, 38), Text = text,
                Font = captionFont, FlatStyle = FlatStyle.Flat, ForeColor = primary ? Color.White : Visual.Ink,
                BackColor = primary ? Visual.Blue : Visual.White, DialogResult = result, Cursor = Cursors.Hand };
            button.FlatAppearance.BorderSize = 0;
            Visual.Clip(button, 12);
            return button;
        }

        private void SaveChanges()
        {
            string name = title.Text.Trim();
            if (name.Length == 0) { error.Text = "请填写任务标题。"; title.Focus(); return; }
            string starts = DateValue(start), ends = DateValue(end);
            if (starts.Length > 0 && ends.Length > 0 && string.CompareOrdinal(starts, ends) > 0)
            {
                error.Text = "截止时间不能早于开始时间。";
                end.Focus();
                return;
            }
            Changes = new Dictionary<string, object>();
            Add("title", task.title ?? "", name);
            Add("note", task.note ?? "", note.Text.Trim());
            Add("quadrant", task.quadrant, Visual.Keys[quadrant.SelectedIndex]);
            Add("priority", task.priority <= 0 ? 3 : task.priority, (int)priority.Value);
            Add("startAt", task.startAt ?? "", starts);
            Add("endAt", task.endAt ?? "", ends);
            Add("progress", task.progress, (int)progress.Value);
            Add("showProgress", task.showProgress, showProgress.Checked);
            Add("remind", task.remind, reminder.Checked);
            DialogResult = DialogResult.OK;
        }

        private void Add<T>(string key, T before, T after)
        {
            if (creating || !EqualityComparer<T>.Default.Equals(before, after)) Changes[key] = after;
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) { textFont.Dispose(); captionFont.Dispose(); headingFont.Dispose(); }
        }
    }
}

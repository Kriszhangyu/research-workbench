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
        private readonly Font textFont = Visual.Font(14);
        private readonly Font captionFont = Visual.Font(12);
        private readonly TextBox title, note;
        private readonly ComboBox quadrant;
        private readonly NumericUpDown priority, progress;
        private readonly DateTimePicker start, end;
        private readonly CheckBox showProgress, reminder;
        private readonly Label error;
        internal Dictionary<string, object> Changes { get; private set; }

        internal TaskEditor(TodoTask task)
        {
            this.task = task;
            Text = "编辑待办";
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = Visual.Size(478, 545);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.CenterParent;
            BackColor = Visual.Canvas;
            Font = textFont;

            Caption("标题", 20, 14);
            title = new TextBox { Bounds = Visual.Rect(20, 36, 438, 37), Text = task.title, MaxLength = 120, Multiline = true };
            Caption("备注", 20, 76);
            note = new TextBox { Bounds = Visual.Rect(20, 99, 438, 100), Text = task.note, Multiline = true, AcceptsReturn = true, ScrollBars = ScrollBars.Vertical, MaxLength = 2000 };
            Caption("象限", 20, 211);
            quadrant = new ComboBox { Bounds = Visual.Rect(20, 235, 226, 34), DropDownStyle = ComboBoxStyle.DropDownList };
            quadrant.Items.AddRange(Visual.Labels);
            quadrant.SelectedIndex = Math.Max(0, Array.IndexOf(Visual.Keys, task.quadrant));
            Caption("星级（1–5）", 264, 211);
            priority = Number(264, 235, 194, 1, 5, task.priority);
            Caption("开始时间（北京时间）", 20, 274);
            start = Date(20, task.startAt);
            Caption("截止时间（北京时间）", 247, 274);
            end = Date(247, task.endAt);

            Caption("进度（%）", 20, 342);
            progress = Number(20, 366, 107, 0, 100, task.progress);
            showProgress = new CheckBox { Bounds = Visual.Rect(147, 365, 129, 32), Text = "显示进度条", Checked = task.showProgress };
            reminder = new CheckBox { Bounds = Visual.Rect(275, 365, 185, 32), Text = "提前 30 分钟提醒", Checked = task.remind };
            error = new Label { Bounds = Visual.Rect(20, 418, 438, 40), Font = captionFont, ForeColor = Visual.Accent[0] };
            var cancel = Button("取消", 286, DialogResult.Cancel);
            var save = Button("保存", 375, DialogResult.None);
            save.ForeColor = Color.White;
            save.BackColor = Visual.Blue;
            save.Click += (sender, e) => SaveChanges();
            Controls.AddRange(new Control[] { title, note, quadrant, priority, start, end, progress, showProgress, reminder, error, cancel, save });
            CancelButton = cancel;
            AcceptButton = save;
            Shown += (sender, e) => { title.Focus(); title.SelectionStart = title.TextLength; };
        }

        private void Caption(string value, int x, int y)
        {
            Controls.Add(new Label { Bounds = Visual.Rect(x, y, 209, 22), Font = captionFont, ForeColor = Visual.Muted, Text = value });
        }

        private static NumericUpDown Number(int x, int y, int width, int minimum, int maximum, int value)
        {
            return new NumericUpDown { Bounds = Visual.Rect(x, y, width, 36), Minimum = minimum, Maximum = maximum, Value = Math.Max(minimum, Math.Min(maximum, value)) };
        }

        private static DateTimePicker Date(int x, string stored)
        {
            var input = new DateTimePicker { Bounds = Visual.Rect(x, 300, 208, 36), Format = DateTimePickerFormat.Custom,
                CustomFormat = "yyyy-MM-dd  HH:mm", ShowCheckBox = true };
            DateTime value;
            if (DateTime.TryParseExact(stored, Minute, CultureInfo.InvariantCulture, DateTimeStyles.None, out value) && value >= input.MinDate && value <= input.MaxDate)
            {
                input.Value = value;
                input.Checked = true;
            }
            else
            {
                input.Value = DateTime.UtcNow.AddHours(8);
                input.Checked = false;
            }
            return input;
        }

        private static string DateValue(DateTimePicker input)
        {
            return input.Checked ? input.Value.ToString(Minute, CultureInfo.InvariantCulture) : "";
        }

        private static Button Button(string text, int left, DialogResult result)
        {
            var button = new Button { Bounds = Visual.Rect(left, 480, 83, 37), Text = text, FlatStyle = FlatStyle.Flat,
                BackColor = Color.White, DialogResult = result };
            button.FlatAppearance.BorderSize = 0;
            Visual.Clip(button, 10);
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
            Add("title", task.title, name);
            Add("note", task.note ?? "", note.Text.Trim());
            Add("quadrant", task.quadrant, Visual.Keys[quadrant.SelectedIndex]);
            Add("priority", task.priority, (int)priority.Value);
            Add("startAt", task.startAt ?? "", starts);
            Add("endAt", task.endAt ?? "", ends);
            Add("progress", task.progress, (int)progress.Value);
            Add("showProgress", task.showProgress, showProgress.Checked);
            Add("remind", task.remind, reminder.Checked);
            DialogResult = DialogResult.OK;
        }

        private void Add<T>(string key, T before, T after)
        {
            if (!EqualityComparer<T>.Default.Equals(before, after)) Changes[key] = after;
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) { textFont.Dispose(); captionFont.Dispose(); }
        }
    }
}

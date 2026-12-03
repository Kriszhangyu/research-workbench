using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace ResearchWorkbench
{
    public sealed class Preferences
    {
        public bool hidden { get; set; }
        public bool reminders { get; set; }
        public int opacity { get; set; }
    }

    public sealed class TodoFields
    {
        public string title { get; set; }
        public string note { get; set; }
        public string quadrant { get; set; }
        public string endAt { get; set; }
    }

    public sealed class TodoTask
    {
        public string id { get; set; }
        public string title { get; set; }
        public string note { get; set; }
        public string startAt { get; set; }
        public string quadrant { get; set; }
        public string endAt { get; set; }
        public string completed { get; set; }
        public int priority { get; set; }
        public int progress { get; set; }
        public bool pendingComplete { get; set; }
        public bool showProgress { get; set; }
        public bool remind { get; set; }
        public override string ToString() { return title; }
    }

    public sealed class Draft
    {
        public string id { get; set; }
        public TodoFields fields { get; set; }
    }

    public sealed class Snapshot
    {
        public bool linked { get; set; }
        public TodoTask[] tasks { get; set; }
        public Draft[] drafts { get; set; }
        public int pending { get; set; }
        public Preferences preferences { get; set; }
    }

    public sealed class NoticeBatch
    {
        public TodoTask[] notices { get; set; }
    }

    internal sealed class TodoService : IDisposable
    {
        internal readonly string Home;
        internal readonly int Port;
        private readonly string tokenPath;
        private Process child;

        internal TodoService()
        {
            Home = Environment.GetEnvironmentVariable("WORKBENCH_TODO_HOME");
            if (string.IsNullOrEmpty(Home)) Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ResearchWorkbenchTodo");
            if (!int.TryParse(Environment.GetEnvironmentVariable("WORKBENCH_TODO_PORT"), out Port)) Port = 8739;
            tokenPath = Path.Combine(Home, "pairing-token");
        }

        internal string Token { get { return File.ReadAllText(tokenPath).Trim(); } }

        private static JavaScriptSerializer Json()
        {
            return new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 };
        }

        internal static T Parse<T>(string input) { return Json().Deserialize<T>(input); }
        internal static string Serialize(object value) { return Json().Serialize(value); }

        internal string Request(string path, object value = null)
        {
            var request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Port + path);
            request.Proxy = null;
            request.Timeout = 1800;
            request.ReadWriteTimeout = 1800;
            request.Headers[HttpRequestHeader.Authorization] = "Bearer " + Token;
            if (value != null)
            {
                var bytes = Encoding.UTF8.GetBytes(Serialize(value));
                request.Method = "POST";
                request.ContentType = "application/json; charset=utf-8";
                request.ContentLength = bytes.Length;
                using (var stream = request.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
            }
            try
            {
                using (var response = request.GetResponse())
                using (var reader = new StreamReader(response.GetResponseStream()))
                    return reader.ReadToEnd();
            }
            catch (WebException error)
            {
                if (error.Response == null) throw;
                using (var response = error.Response)
                using (var reader = new StreamReader(response.GetResponseStream()))
                {
                    var detail = Parse<System.Collections.Generic.Dictionary<string, string>>(reader.ReadToEnd());
                    throw new InvalidOperationException(detail.ContainsKey("error") ? detail["error"] : error.Message, error);
                }
            }
        }

        internal string Start(string node, string script)
        {
            try { return Request("/state"); }
            catch (IOException) { }
            catch (WebException) { }
            child = Process.Start(new ProcessStartInfo(node, "\"" + script + "\"")
            {
                UseShellExecute = false,
                CreateNoWindow = true
            });
            for (int attempt = 0; attempt < 25; attempt++)
            {
                Thread.Sleep(150);
                try { return Request("/state"); }
                catch (IOException) { }
                catch (WebException) { }
                if (child.HasExited) break;
            }
            throw new InvalidOperationException("桌面 Todo 本机服务无法启动（端口 " + Port + "）。");
        }

        public void Dispose()
        {
            if (child == null) return;
            try { if (!child.HasExited) child.Kill(); }
            catch (InvalidOperationException) { }
            finally { child.Dispose(); }
        }
    }

    public sealed class DockSpot
    {
        public bool left { get; set; }
        public double fraction { get; set; }
    }

    internal sealed class DockLayout
    {
        private readonly string path;
        internal readonly DockSpot[] Spots;

        internal DockLayout(string home)
        {
            path = Path.Combine(home, "widget-layout.json");
            if (File.Exists(path))
            {
                try
                {
                    var saved = TodoService.Parse<DockSpot[]>(File.ReadAllText(path));
                    if (saved != null && saved.Length == 4 && Array.TrueForAll(saved, spot => spot != null && spot.fraction >= 0 && spot.fraction <= 1))
                    {
                        Spots = saved;
                        return;
                    }
                }
                catch (ArgumentException) { }
                catch (InvalidOperationException) { }
            }
            Spots = DefaultSpots();
        }

        private static DockSpot[] DefaultSpots()
        {
            return new[] { new DockSpot { fraction = .36 }, new DockSpot { fraction = .45 },
                new DockSpot { fraction = .54 }, new DockSpot { fraction = .63 } };
        }

        internal void Remember(int index, bool left, int top, Rectangle area, Size size)
        {
            Spots[index].left = left;
            Spots[index].fraction = Math.Max(0, Math.Min(1, (top - area.Top) / (double)Math.Max(1, area.Height - size.Height)));
            var temporary = path + ".next";
            File.WriteAllText(temporary, TodoService.Serialize(Spots));
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }

        internal int FindFreeTop(int desired, bool left, Rectangle area, Size size, Rectangle[] occupied)
        {
            int x = left ? area.Left : area.Right - size.Width;
            int range = Math.Max(0, area.Height - size.Height);
            int requested = Math.Max(area.Top, Math.Min(area.Top + range, desired));
            for (int distance = 0; distance <= range; distance++)
            {
                foreach (int top in new[] { requested + distance, requested - distance })
                {
                    if (top < area.Top || top > area.Top + range) continue;
                    var candidate = new Rectangle(x, top, size.Width, size.Height);
                    if (!Array.Exists(occupied, rect => !rect.IsEmpty && Rectangle.Inflate(rect, 0, 5).IntersectsWith(candidate))) return top;
                }
            }
            return requested;
        }

        internal Rectangle[] Place(Rectangle area, Size size)
        {
            var result = new Rectangle[Spots.Length];
            for (int index = 0; index < Spots.Length; index++)
            {
                DockSpot spot = Spots[index];
                int range = Math.Max(0, area.Height - size.Height);
                int top = area.Top + (int)Math.Round(spot.fraction * range);
                int left = spot.left ? area.Left : area.Right - size.Width;
                int freeTop = FindFreeTop(top, spot.left, area, size, result);
                result[index] = new Rectangle(left, freeTop, size.Width, size.Height);
            }
            return result;
        }
    }

    internal static class Visual
    {
        internal static readonly Color Ink = Color.FromArgb(27, 31, 39);
        internal static readonly Color Muted = Color.FromArgb(87, 96, 110);
        internal static readonly Color Canvas = Color.FromArgb(246, 248, 252);
        internal static readonly Color White = Color.White;
        internal static readonly Color Line = Color.FromArgb(224, 229, 238);
        internal static readonly Color Blue = Color.FromArgb(24, 93, 206);
        internal static readonly Color[] Accent = { Color.FromArgb(165, 61, 87), Color.FromArgb(130, 86, 23), Color.FromArgb(30, 93, 169), Color.FromArgb(35, 111, 96) };
        internal static readonly Color[] Tint = { Color.FromArgb(254, 241, 245), Color.FromArgb(253, 245, 227), Color.FromArgb(236, 244, 255), Color.FromArgb(234, 246, 242) };
        internal static readonly string[] Labels = { "重要紧急", "重要不紧急", "紧急不重要", "不重要不紧急" };
        internal static readonly string[] Keys = { "urgentImportant", "important", "urgent", "neither" };

        internal static float Scale { get; private set; }

        internal static void Initialize(string testDpi)
        {
            using (var screen = Graphics.FromHwnd(IntPtr.Zero)) Scale = screen.DpiX / 96f;
            int dpi;
            if (int.TryParse(testDpi, out dpi) && dpi >= 96 && dpi <= 288) Scale = dpi / 96f;
        }

        internal static int Px(int size) { return (int)Math.Round(size * Scale); }
        internal static Rectangle Rect(int x, int y, int width, int height) { return new Rectangle(Px(x), Px(y), Px(width), Px(height)); }
        internal static Size Size(int width, int height) { return new Size(Px(width), Px(height)); }

        internal static Font Font(float pixels, FontStyle style = FontStyle.Regular)
        {
            return new Font("Microsoft YaHei UI", pixels * Scale, style, GraphicsUnit.Pixel);
        }

        internal static GraphicsPath Rounded(Rectangle rect, int radius)
        {
            var path = new GraphicsPath();
            int d = Math.Min(radius * 2, Math.Min(rect.Width, rect.Height));
            if (d < 2) { path.AddRectangle(rect); return path; }
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        internal static void Fill(Graphics graphics, Rectangle rect, int radius, Color color)
        {
            using (var path = Rounded(rect, radius))
            using (var brush = new SolidBrush(color)) graphics.FillPath(brush, path);
        }

        internal static void Clip(Control control, int radius)
        {
            var old = control.Region;
            using (var path = Rounded(control.ClientRectangle, Px(radius))) control.Region = new Region(path);
            if (old != null) old.Dispose();
        }

        internal static void Text(Graphics g, string text, Font font, Rectangle bounds, Color color, StringAlignment align = StringAlignment.Near, bool wrap = false)
        {
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            using (var brush = new SolidBrush(color))
            using (var format = new StringFormat { Alignment = align, LineAlignment = wrap ? StringAlignment.Near : StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter })
            {
                format.FormatFlags = StringFormatFlags.LineLimit;
                if (!wrap) format.FormatFlags |= StringFormatFlags.NoWrap;
                g.DrawString(text ?? "", font, brush, bounds, format);
            }
        }
    }
}

import { run } from "process";
import { normalizeTaskbarColor } from "./taskbar-theme";

// NSH 0.9.0 disables ColorEyeDropper on Windows. A temporary WinForms
// window owns mouse capture only while picking. No screen image is saved.
const sampler = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public sealed class NStatsDropper : Form {
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window, IntPtr dc);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr dc, int x, int y);

    Color sample;
    string selected;
    bool picking;

    public static string Pick() {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
        using (var picker = new NStatsDropper()) {
            picker.ShowDialog();
            return picker.selected;
        }
    }

    NStatsDropper() {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        DoubleBuffered = true;
        BackColor = Color.FromArgb(32, 37, 46);
        Size = new Size(162, 38);
        Cursor = Cursors.Cross;
        Preview(Cursor.Position);
        Shown += delegate {
            Activate();
            Capture = true;
            picking = true;
            Cursor.Current = Cursors.Cross;
            if (!Capture) Close();
        };
        MouseMove += delegate { Preview(Cursor.Position); };
        MouseDown += delegate(object sender, MouseEventArgs e) {
            if (e.Button == MouseButtons.Left) {
                Preview(Cursor.Position);
                if (!sample.IsEmpty) selected = ColorTranslator.ToHtml(sample);
            }
            picking = false;
            Close();
        };
        MouseCaptureChanged += delegate { if (picking && !Capture) Close(); };
        Deactivate += delegate { if (picking) Close(); };
        KeyDown += delegate(object sender, KeyEventArgs e) { if (e.KeyCode == Keys.Escape) Close(); };
    }

    void Preview(Point p) {
        var area = Screen.FromPoint(p).Bounds;
        Location = new Point(p.X + Width + 22 > area.Right ? p.X - Width - 18 : p.X + 18,
                             p.Y + Height + 22 > area.Bottom ? p.Y - Height - 18 : p.Y + 18);
        IntPtr dc = GetDC(IntPtr.Zero);
        if (dc == IntPtr.Zero) { sample = Color.Empty; return; }
        try {
            uint pixel = GetPixel(dc, p.X, p.Y);
            sample = pixel == UInt32.MaxValue ? Color.Empty :
                Color.FromArgb((int)pixel & 255, (int)(pixel >> 8) & 255, (int)(pixel >> 16) & 255);
        } finally { ReleaseDC(IntPtr.Zero, dc); }
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e) {
        using (var brush = new SolidBrush(sample)) e.Graphics.FillRectangle(brush, 8, 8, 22, 22);
        e.Graphics.DrawRectangle(Pens.White, 8, 8, 22, 22);
        string hex = sample.IsEmpty ? "—" : ColorTranslator.ToHtml(sample);
        TextRenderer.DrawText(e.Graphics, hex + "   [Esc]", Font, new Rectangle(35, 0, Width - 36, Height),
            Color.White, TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
    }
}
'@
[NStatsDropper]::Pick()
`;

export async function pickScreenColor() {
  const result = await run("powershell.exe", ["-NoProfile", "-NoLogo", "-STA", "-NonInteractive", "-Command", sampler],
    { timeoutMs: 60000 });
  if (result.code !== 0) throw new Error("Could not open the Windows color sampler");
  return normalizeTaskbarColor(result.stdout);
}

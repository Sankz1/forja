using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Forja
{
    const string Url = "http://127.0.0.1:5180/";
    const string FallbackDir = @"C:\Users\edevi\forja";
    const string EdgePath = @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe";

    static string LocalDir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Forja");
    }

    static bool Ping(int timeoutMs)
    {
        try
        {
            HttpWebRequest rq = (HttpWebRequest)WebRequest.Create(Url + "api/ping");
            rq.Timeout = timeoutMs;
            rq.ReadWriteTimeout = timeoutMs;
            rq.Proxy = null;
            using (HttpWebResponse rs = (HttpWebResponse)rq.GetResponse())
                return (int)rs.StatusCode == 200;
        }
        catch { return false; }
    }

    static string ProjectDir()
    {
        string here = AppDomain.CurrentDomain.BaseDirectory;
        if (File.Exists(Path.Combine(here, @"server\index.js"))) return here;
        return FallbackDir;
    }

    static string FindNode()
    {
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string c = Path.Combine(pf, @"nodejs\node.exe");
        if (File.Exists(c)) return c;
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string d in path.Split(';'))
        {
            try
            {
                if (d.Trim().Length == 0) continue;
                string p = Path.Combine(d.Trim().Trim('"'), "node.exe");
                if (File.Exists(p)) return p;
            }
            catch { }
        }
        return null;
    }

    static void Error(string msg)
    {
        MessageBox.Show(msg, "Forja", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    static int Stop()
    {
        try
        {
            HttpWebRequest rq = (HttpWebRequest)WebRequest.Create(Url + "api/shutdown");
            rq.Method = "POST";
            rq.ContentLength = 0;
            rq.Timeout = 3000;
            rq.Proxy = null;
            using (rq.GetResponse()) { }
            return 0;
        }
        catch (Exception e)
        {
            if (!Ping(300)) return 0; // ya estaba detenida
            Error("No se pudo detener Forja: " + e.Message);
            return 1;
        }
    }

    static bool StartServer(string logFile)
    {
        string node = FindNode();
        if (node == null)
        {
            Error("No se encontro Node.js (node.exe). Instala Node.js desde https://nodejs.org y vuelve a abrir Forja.");
            return false;
        }
        string dir = ProjectDir();
        if (!File.Exists(Path.Combine(dir, @"server\index.js")))
        {
            Error(@"No se encontro server\index.js en " + dir);
            return false;
        }
        Directory.CreateDirectory(Path.GetDirectoryName(logFile));
        // cmd /c con redireccion al log: node arranca oculto y su salida queda en forja.log
        ProcessStartInfo psi = new ProcessStartInfo();
        psi.FileName = Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe";
        psi.Arguments = "/c \"\"" + node + "\" server/index.js >> \"" + logFile + "\" 2>&1\"";
        psi.WorkingDirectory = dir;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WindowStyle = ProcessWindowStyle.Hidden;
        Process.Start(psi);
        return true;
    }

    static void OpenWindow()
    {
        if (File.Exists(EdgePath))
        {
            string profile = Path.Combine(LocalDir(), "edge");
            Process.Start(EdgePath, "--app=" + Url + " --user-data-dir=\"" + profile + "\"");
        }
        else Process.Start(Url);
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--stop") return Stop();

        if (!Ping(300))
        {
            string log = Path.Combine(LocalDir(), "forja.log");
            if (!StartServer(log)) return 1;
            DateTime end = DateTime.UtcNow.AddSeconds(10);
            bool up = false;
            while (DateTime.UtcNow < end)
            {
                if (Ping(300)) { up = true; break; }
                Thread.Sleep(50);
            }
            if (!up)
            {
                Error("Forja no pudo arrancar. Revisa el registro:\n" + log);
                return 1;
            }
        }
        OpenWindow();
        return 0;
    }
}

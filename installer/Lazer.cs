using System;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Reflection;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Windows.Forms;
using System.Linq;
using System.Runtime.InteropServices;
[assembly:AssemblyTitle("Mytabs Lazer")]
[assembly:AssemblyProduct("Mytabs Lazer")]
[assembly:AssemblyDescription("Mytabs Lazer")]
[assembly:AssemblyVersion("0.71.2.0")]
class Wizard:Form {
 const string Brand="Mytabs Lazer",Exe="Mytabs Lazer.exe";
 const int W=888,H=544;
 static readonly Color White=C("f6f5ff"),Soft=C("bebad9"),Purple=C("b5a5ff"),Blue=C("8ca9ff"),Line=C("464365"),Ink=C("161529");
 static Color C(string hex){return ColorTranslator.FromHtml("#"+hex);}
 float displayed=0;
 readonly Timer tick=new Timer{Interval=16};
 static string PathLabel(string value){
  string root=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)+Path.DirectorySeparatorChar;
  return value.StartsWith(root,StringComparison.OrdinalIgnoreCase)?"%LOCALAPPDATA%"+Path.DirectorySeparatorChar+value.Substring(root.Length):value;
 }
 int page=1,progress=0,hot=-1,focus=0,held=-1;
 float scale=1;
 bool desktop=true,launch=true,keyboard=false;
 string dest=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs",Brand),error="",status="正在准备安装",installed="";
 static readonly string[] Titles={"","安装设置","正在安装","安装完成"};
 static readonly string[] Steps={"","设置","安装","完成"};
 static readonly string[] Next={"","开始安装","","完成"};
 [DllImport("user32.dll")]static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")]static extern bool ReleaseCapture();
 [DllImport("user32.dll")]static extern IntPtr SendMessage(IntPtr h,int m,int w,int l);
 [DllImport("gdi32.dll")]static extern IntPtr CreateRoundRectRgn(int x,int y,int r,int b,int w,int h);
 [DllImport("gdi32.dll")]static extern bool DeleteObject(IntPtr obj);
 static GraphicsPath Round(RectangleF r,float radius){
  var p=new GraphicsPath();float d=Math.Min(radius*2,Math.Min(r.Width,r.Height));
  p.AddArc(r.X,r.Y,d,d,180,90);p.AddArc(r.Right-d,r.Y,d,d,270,90);p.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);p.AddArc(r.X,r.Bottom-d,d,d,90,90);p.CloseFigure();return p;
 }
 static void Panel(Graphics g,RectangleF r,float rad,Color c,Color edge=default(Color)){
  using(var p=Round(r,rad))using(var b=new SolidBrush(c)){g.FillPath(b,p);if(!edge.IsEmpty)using(var k=new Pen(edge))g.DrawPath(k,p);}
 }
 static void TextAt(Graphics g,string s,float x,float y,float w,float h,float size,Color c,bool bold=false,bool center=false,bool latin=false){
  using(var f=new Font(latin?"Segoe UI":"Microsoft YaHei UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel))
  using(var brush=new SolidBrush(c))using(var fmt=new StringFormat()){
   fmt.Alignment=center?StringAlignment.Center:StringAlignment.Near;fmt.LineAlignment=StringAlignment.Center;
   fmt.FormatFlags=StringFormatFlags.NoWrap;fmt.Trimming=StringTrimming.EllipsisPath;
   g.DrawString(s,f,brush,new RectangleF(x,y,w,h),fmt);
  }
 }
 static void Stroke(Graphics g,Color c,float w,params float[] points){
  using(var pen=new Pen(c,w)){pen.StartCap=pen.EndCap=LineCap.Round;pen.LineJoin=LineJoin.Round;
   var a=new PointF[points.Length/2];for(int i=0;i<a.Length;i++)a[i]=new PointF(points[2*i],points[2*i+1]);g.DrawLines(pen,a);}
 }
 static void Glow(Graphics g,float x,float y,float r,Color c){
  using(var p=new GraphicsPath()){p.AddEllipse(x-r,y-r,r*2,r*2);using(var b=new PathGradientBrush(p)){b.CenterColor=c;b.SurroundColors=new[]{Color.FromArgb(0,c)};g.FillPath(b,p);}}
 }
 static void Check(Graphics g,float x,float y,Color c){Stroke(g,c,2.2f,x-5,y,x-1,y+4,x+6,y-4);}
 static void Hero(Graphics g){
  var state=g.Save();g.SetClip(new Rectangle(0,0,330,H));
  using(var bg=new LinearGradientBrush(new Rectangle(0,0,330,H),C("362c61"),C("1e1b39"),65))g.FillRectangle(bg,0,0,330,H);
  Glow(g,164,229,264,Color.FromArgb(144,137,101,249));
  for(int r=115;r<300;r+=48)using(var pen=new Pen(Color.FromArgb(34,White),1))g.DrawEllipse(pen,165-r,226-r,r*2,r*2);
  using(var stream=Resource("logo"))using(var img=Image.FromStream(stream)){
   g.InterpolationMode=InterpolationMode.HighQualityBicubic;
   g.DrawImage(img,new Rectangle(70,131,190,190));
  }
  TextAt(g,Brand,0,338,330,48,30,White,true,true,true);
  TextAt(g,"0.71.1    /    Windows x64",0,389,330,25,14,Soft,false,true,true);
  g.Restore(state);
 }
 RectangleF Box(int n){
  switch(n){
   case 0:return new RectangleF(649,451,183,51);
   case 1:return new RectangleF(382,452,109,48);
   case 2:return new RectangleF(780,233,49,44);
   case 3:return new RectangleF(382,page==3?311:312,380,34);

   case 5:return new RectangleF(840,9,37,36);
   case 6:return new RectangleF(802,9,36,36);
   default:return RectangleF.Empty;
  }
 }
 int[] Actions(){return page==2?new[]{6}:page==1?new[]{2,3,1,0,6,5}:new[]{3,0,6,5};}
 void Option(Graphics g,int i,bool enabled,string label){
  var r=Box(i);Panel(g,new RectangleF(r.X+3,r.Y+7,20,20),6,enabled?Purple:C("282640"),enabled?Purple:Soft);
  if(enabled)Check(g,r.X+13,r.Y+17,Ink);
  TextAt(g,label,r.X+31,r.Y,347,r.Height,15,hot==i?Purple:White);
 }
 void Draw(Graphics g){
  g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
  g.Clear(Ink);Hero(g);
  Glow(g,760,110,300,Color.FromArgb(24,127,109,236));
  Stroke(g,C("413b62"),1,330,0,330,H);
  foreach(var i in new[]{5,6})if(hot==i&&Actions().Contains(i))Panel(g,Box(i),9,i==5?C("864969"):C("383450"));
  Stroke(g,page==2?Line:Soft,1.5f,853,22,864,33);Stroke(g,page==2?Line:Soft,1.5f,864,22,853,33);Stroke(g,Soft,1.6f,814,28,826,28);
  for(int i=1;i<4;i++){
   int x=399+(i-1)*173;
   if(i<3)Stroke(g,i<page?Purple:Line,1.5f,x+60,83,x+146,83);
   if(page==i)Glow(g,x,83,29,Color.FromArgb(80,Purple));
   Panel(g,new RectangleF(x-14,69,28,28),14,i<=page?Purple:C("24233d"),i<=page?Purple:Line);
   if(i<page)Check(g,x,83,Ink);else TextAt(g,i.ToString(),x-14,68,28,29,14,i==page?Ink:Soft,true,true,true);
   TextAt(g,Steps[i],x+18,67,52,31,14,i<=page?White:Soft,i==page);
  }
  if(page==1){
   TextAt(g,Titles[1],380,127,450,50,30,White,true);
   TextAt(g,IsManaged(dest)?"覆盖升级 · 保留曲库":"安装位置",382,193,240,30,15,White,true);
   TextAt(g,"建议预留 500 MB 空间",636,194,235,28,13,Soft);
   Panel(g,new RectangleF(384,231,448,48),14,C("24233d"),hot==2?Purple:Line);
   TextAt(g,PathLabel(dest),395,233,380,44,14,White);
   Panel(g,Box(2),11,hot==2?Line:C("353050"));
   Stroke(g,Purple,1.7f,795,262,795,248,802,248,805,251,814,251,814,262,795,262);
   Option(g,3,desktop,"创建桌面快捷方式");
  }else if(page==2){
   TextAt(g,Titles[2]+" "+Brand,380,148,475,55,29,White,true);

   TextAt(g,status,382,291,349,38,16,White,true);
   TextAt(g,progress+"%",746,284,90,50,24,Purple,true,true,true);
   Panel(g,new RectangleF(385,345,446,12),6,C("353252"));
   if(displayed>0){var r=new RectangleF(385,345,Math.Max(2,4.46f*displayed),12);using(var p=Round(r,6))using(var fill=new LinearGradientBrush(r,Blue,Purple,0f))g.FillPath(fill,p);}
  }else{
   Glow(g,416,192,66,Color.FromArgb(80,Purple));Panel(g,new RectangleF(385,161,62,62),31,Purple);
   Stroke(g,Ink,4,403,192,412,201,430,182);
   TextAt(g,Titles[3],464,157,358,66,32,White,true);
   TextAt(g,Brand+" 已安装到",382,242,454,27,16,White);
   TextAt(g,PathLabel(installed),382,271,450,28,14,Soft);
   Option(g,3,launch,"立即启动 "+Brand);
  }
  if(error!="")TextAt(g,error,382,388,455,31,14,C("ffb8cc"));
  Stroke(g,C("34314e"),1,385,423,831,423);
  if(page!=2){
   if(page!=3){
    if(hot==1)Panel(g,Box(1),24,C("302d49"));
    TextAt(g,"取消",382,451,109,49,16,hot==1?White:Soft,false,true);
   }
   var r=Box(0);if(held==0)r.Offset(0,2);
   using(var p=Round(r,26))using(var fill=new LinearGradientBrush(r,hot==0?C("cebfff"):Purple,hot==0?C("acc3ff"):Blue,8f))g.FillPath(fill,p);
   TextAt(g,Next[page],r.X,r.Y,r.Width-20,r.Height,17,Ink,true,true);
   if(page==3)Check(g,793,r.Y+26,Ink);
   else {Stroke(g,Ink,2,786,r.Y+26,801,r.Y+26);Stroke(g,Ink,2,795,r.Y+20,801,r.Y+26,795,r.Y+32);}
  }
  if(keyboard&&Actions().Contains(focus)){
   var r=Box(focus);r.Inflate(3,3);Panel(g,r,focus<2?26:10,Color.Transparent,White);
  }
  Panel(g,new RectangleF(.5f,.5f,W-1,H-1),17,Color.Transparent,Line);
 }
 protected override void Dispose(bool disposing){if(disposing)tick.Dispose();base.Dispose(disposing);}
 protected override void OnPaint(PaintEventArgs e){e.Graphics.ScaleTransform(scale,scale);Draw(e.Graphics);}
 int Hit(MouseEventArgs e){foreach(var n in Actions())if(Box(n).Contains(e.X/scale,e.Y/scale))return n;return -1;}
 Wizard(){
  Text=Brand;AccessibleName=Brand;FormBorderStyle=FormBorderStyle.None;AutoScaleMode=AutoScaleMode.None;
  StartPosition=FormStartPosition.CenterScreen;DoubleBuffered=true;BackColor=Ink;Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  var area=Screen.PrimaryScreen.WorkingArea;
  using(var g=CreateGraphics())scale=Math.Min(g.DpiX/96f,Math.Min((area.Width-18f)/W,(area.Height-18f)/H));
  ClientSize=new Size((int)(W*scale),(int)(H*scale));
  int radius=(int)(34*scale);var region=CreateRoundRectRgn(0,0,Width+1,Height+1,radius,radius);Region=Region.FromHrgn(region);DeleteObject(region);
  tick.Tick+=(s,e)=>{if(page!=2){tick.Stop();return;}if(displayed<progress){displayed=Math.Min(progress,displayed+Math.Max(.6f,(progress-displayed)*.23f));Invalidate();}};
  MouseMove+=(s,e)=>{int n=Hit(e);if(n!=hot){hot=n;Cursor=n<0?Cursors.Default:Cursors.Hand;Invalidate();}};
  MouseLeave+=(s,e)=>{hot=-1;Invalidate();};
  MouseDown+=(s,e)=>{if(e.Button!=MouseButtons.Left)return;keyboard=false;held=Hit(e);Invalidate();
   if(held<0&&(e.Y<55*scale||e.X<330*scale)){ReleaseCapture();SendMessage(Handle,161,2,0);}
  };
  MouseUp+=(s,e)=>{int n=held;held=-1;Invalidate();if(n>=0&&Hit(e)==n)ActivateItem(n);};
  FormClosing+=(s,e)=>{if(page==2)e.Cancel=true;};
 }
 protected override bool ProcessCmdKey(ref Message msg,Keys keys){
  if(keys==Keys.Tab||keys==(Keys.Tab|Keys.Shift)){
   int[] a=Actions();int i=Array.IndexOf(a,focus);focus=a[(i+(keys==Keys.Tab?1:-1)+a.Length)%a.Length];keyboard=true;Invalidate();return true;
  }
  if(keys==Keys.Enter||keys==Keys.Space){if(page!=2)ActivateItem(focus);return true;}
  if(keys==Keys.Escape){if(page!=2)Close();return true;}
  return base.ProcessCmdKey(ref msg,keys);
 }
 void ShowPage(int n){page=n;hot=-1;focus=0;Cursor=Cursors.Default;error="";AccessibleDescription=Titles[n];Invalidate();}
 async void ActivateItem(int n){
  if(!Actions().Contains(n))return;
  if(n==6){WindowState=FormWindowState.Minimized;return;}
  if(n==5){Close();return;}
  if(n==1){Close();return;}
  if(n==3){if(page==3)launch=!launch;else desktop=!desktop;Invalidate();return;}

  if(n==2){
   using(var picker=new FolderBrowserDialog{Description="选择安装位置，将自动创建 Mytabs Lazer 文件夹",SelectedPath=Path.GetDirectoryName(dest)}){
    if(picker.ShowDialog(this)==DialogResult.OK){dest=Path.GetFileName(picker.SelectedPath)==Brand?picker.SelectedPath:Path.Combine(picker.SelectedPath,Brand);error="";Invalidate();}
   }
   return;
  }

  if(page==3){
   try{if(launch)Process.Start(new ProcessStartInfo(Path.Combine(installed,Exe)){WorkingDirectory=installed,UseShellExecute=true});Close();}
   catch(Exception ex){MessageBox.Show(this,ex.Message,Brand);}
   return;
  }
  displayed=progress=0;status="正在校验安装包";ShowPage(2);tick.Start();
  try{
   installed=dest;
   await Task.Run(()=>Install(installed,(v,s)=>BeginInvoke(new Action(()=>{progress=v;status=s;Invalidate();}))));
   progress=98;status="正在设置快捷方式";Invalidate();
   if(desktop)Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),installed);
   Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.Programs),installed);
   progress=100;status="安装完成";Invalidate();await Task.Delay(300);ShowPage(3);
  }catch(Exception ex){ShowPage(1);error=ex.Message;Invalidate();MessageBox.Show(this,ex.Message,Brand,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
 }
 static void Shortcut(string dir,string installed){
  Directory.CreateDirectory(dir);
  dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
  dynamic link=shell.CreateShortcut(Path.Combine(dir,Brand+".lnk"));
  link.TargetPath=Path.Combine(installed,Exe);link.WorkingDirectory=installed;link.Description=Brand;link.IconLocation=Path.Combine(installed,"Mytabs.ico")+",0";link.Save();
 }
 static Stream Resource(string s){return Assembly.GetExecutingAssembly().GetManifestResourceStream(s);}
 static string Hash(Stream s){using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(s)).Replace("-","").ToLowerInvariant();}
 static bool IsManaged(string target){
  try{
   string mark=Path.Combine(target,".lazer-package");
   return Directory.Exists(target)&&(File.GetAttributes(target)&FileAttributes.ReparsePoint)==0
    &&File.Exists(mark)&&System.Text.RegularExpressions.Regex.IsMatch(File.ReadAllText(mark).Trim(),"^[a-fA-F0-9]{64}$")
    &&File.Exists(Path.Combine(target,Exe))&&File.Exists(Path.Combine(target,@"resources\backend\mytabs-server.exe"));
  }catch{return false;}
 }
 static void RequireClosed(string target){
  foreach(var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Exe))){
   using(p){
    bool same=false;
    try{same=String.Equals(p.MainModule.FileName,Path.Combine(target,Exe),StringComparison.OrdinalIgnoreCase);}catch{}
    if(same)throw new IOException("请退出正在运行的 Mytabs Lazer，再继续升级。");
   }
  }
 }
 static void Install(string target,Action<int,string> show){
  target=Path.GetFullPath(target);
  string parent=Path.GetDirectoryName(target);
  if(string.IsNullOrEmpty(parent)||target.Length>165)throw new IOException("请使用较短的本地安装路径。");
  string digest;
  using(var rd=new StreamReader(Resource("digest")))digest=rd.ReadToEnd().Trim();
  using(var stream=Resource("payload")){
   if(Hash(stream)!=digest)throw new InvalidDataException("安装包校验失败，请重新获取安装程序。");
   show(8,"正在检查安装位置");
   stream.Position=0;
   using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
    long total=zip.Entries.Sum(x=>x.Length),done=0;
    bool exists=Directory.Exists(target)&&Directory.EnumerateFileSystemEntries(target).Any();
    if(Directory.Exists(target)&&(File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0)throw new IOException("请选择实际的本地安装目录。");
    if(exists){
     string mark=Path.Combine(target,".lazer-package");
     if(!IsManaged(target))throw new IOException("目标文件夹不是受支持的旧版安装，请选择其他位置。");
     RequireClosed(target);
     if(File.ReadAllText(mark).Trim()==digest&&zip.Entries.All(e=>{
      var f=new FileInfo(Path.Combine(target,e.FullName));return f.Exists&&f.Length==e.Length;
     })){show(97,"已安装当前版本");return;}
    }
    Directory.CreateDirectory(parent);
    var drive=new DriveInfo(Path.GetPathRoot(target));if(drive.AvailableFreeSpace<total+10485760)throw new IOException("磁盘空间不足，请更换安装位置。");
    string stage=Path.Combine(parent,".lazer-"+Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(stage);
    try{
     byte[] buf=new byte[262144];int last=8;
     foreach(var entry in zip.Entries){
      string p=Path.GetFullPath(Path.Combine(stage,entry.FullName));
      if(!p.StartsWith(stage+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
      Directory.CreateDirectory(Path.GetDirectoryName(p));
      using(var input=entry.Open())using(var output=new FileStream(p,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
       int bytes;
       while((bytes=input.Read(buf,0,buf.Length))!=0){
        output.Write(buf,0,bytes);done+=bytes;int v=8+(int)(done*86/total);
        if(v!=last){show(v,entry.FullName.StartsWith("resources/backend/")?"正在安装播放引擎":"正在安装应用文件");last=v;}
       }
       if(output.Length!=entry.Length)throw new InvalidDataException("文件解压不完整。");
      }
     }
     show(95,"正在检查曲库与应用文件");
     if(!File.Exists(Path.Combine(stage,Exe))||!File.Exists(Path.Combine(stage,@"resources\backend\mytabs-server.exe")))throw new InvalidDataException("缺少应用程序文件。");
     string collection=Path.Combine(stage,@"resources\collection");
     var scores=Directory.Exists(collection)?Directory.GetDirectories(collection):new string[0];
     foreach(string p in scores){
      if(!File.Exists(Path.Combine(p,"config.json"))||!Directory.GetFiles(p,"tab.gp*").Any())throw new InvalidDataException("曲库文件不完整。");
     }
     using(var input=Resource("icon"))using(var output=File.Create(Path.Combine(stage,"Mytabs.ico")))input.CopyTo(output);
     File.WriteAllText(Path.Combine(stage,".lazer-package"),digest);
     string previous=null;
     if(exists){
      RequireClosed(target);
      if(!IsManaged(target))throw new IOException("安装目录已变化，升级已取消。");
      previous=Path.Combine(parent,Path.GetFileName(target)+".previous-"+Guid.NewGuid().ToString("N"));
      Directory.Move(target,previous);
     }else if(Directory.Exists(target))Directory.Delete(target,false);
     try{Directory.Move(stage,target);}
     catch{
      if(previous!=null&&!Directory.Exists(target))Directory.Move(previous,target);
      throw;
     }
    }finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
   }
  }
 }
 [STAThread]static int Main(string[] args){
  SetProcessDPIAware();
  if(args.Length==2&&args[0]=="--verify"){
   try{Install(args[1],(v,s)=>{});return 0;}catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
  }
  Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
  using(var w=new Wizard()){
   if(args.Length==2&&args[0]=="--upgrade"&&IsManaged(args[1]))w.dest=Path.GetFullPath(args[1]);
   if(args.Length==2&&args[0]=="--preview"){
    Directory.CreateDirectory(args[1]);w.displayed=w.progress=68;w.status="正在安装播放引擎";w.installed=w.dest;
    for(int i=1;i<4;i++)using(var bmp=new Bitmap(W,H))using(var g=Graphics.FromImage(bmp)){
     w.page=i;w.Draw(g);bmp.Save(Path.Combine(args[1],"page"+i+".png"),System.Drawing.Imaging.ImageFormat.Png);
    }
    return 0;
   }
   Application.Run(w);
  }
  return 0;
 }
}

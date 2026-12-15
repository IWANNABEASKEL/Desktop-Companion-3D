using System;
using System.Text;
using System.Linq;
using Windows.Media.Control;
class Song {
 static string Field(string text){return Convert.ToBase64String(Encoding.UTF8.GetBytes(text??""));}
 static T Finish<T>(Windows.Foundation.IAsyncOperation<T> op){
   for(int i=0;i<70&&op.Status==Windows.Foundation.AsyncStatus.Started;i++)System.Threading.Thread.Sleep(15);
   return op.GetResults();
 }
 static int Main(){
  try{
   var manager=Finish(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
   var session=manager.GetCurrentSession();
   if(session==null||session.GetPlaybackInfo().PlaybackStatus!=GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)return 0;
   var m=Finish(session.TryGetMediaPropertiesAsync());
   if(m.PlaybackType.HasValue && m.PlaybackType.Value!=Windows.Media.MediaPlaybackType.Music)return 0;
   Console.WriteLine(Field(m.Title)+"|"+Field(m.Artist)+"|"+Field(string.Join(", ",m.Genres.ToArray())));
   return 0;
  }catch(Exception ex){Console.Error.WriteLine(ex.GetType().Name+" "+ex.HResult);return 1;}
 }
}
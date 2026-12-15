using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class Devices {}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
interface IDevices {
    void EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
    void GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("D666063F-1587-4E43-81F1-B948E807363F")]
interface IDevice {
    void Activate(ref Guid id, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064")]
interface IMeter {void GetPeakValue(out float value);}
class Peak {
    static void Main(string[] args){
        var parent=Process.GetProcessById(int.Parse(args[0]));
        var devices=(IDevices)new Devices();
        var id=typeof(IMeter).GUID;
        var output=Console.OpenStandardOutput();
        while(!parent.HasExited){
            IDevice device=null;object meter=null;
            try{
                devices.GetDefaultAudioEndpoint(0,1,out device);
                device.Activate(ref id,23,IntPtr.Zero,out meter);
                for(int i=0;i<250&&!parent.HasExited;i++){
                    float level; ((IMeter)meter).GetPeakValue(out level);
                    output.WriteByte((byte)Math.Min(255,Math.Max(0,level*255)));
                    output.Flush();Thread.Sleep(40);
                }
            }catch(COMException){Thread.Sleep(2000);}
            catch(System.IO.IOException){return;}
            finally{
                if(meter!=null)Marshal.ReleaseComObject(meter);
                if(device!=null)Marshal.ReleaseComObject(device);
            }
        }
    }
}

// Copyright Service Well AB. Licensed under Apache-2.0.
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

// Node does not expose mkdirat or RootDirectory. Accept exactly one component,
// verify the opened parent against the caller's snapshot, and never retry by path.
internal static unsafe class Program
{
    static int Main(string[] args)
    {
        if (args.Length != 5 || !Path.IsPathFullyQualified(args[0]) ||
            !ulong.TryParse(args[1], out var device) || !ulong.TryParse(args[2], out var inode) || inode == 0 ||
            args[3] is "" or "." or ".." || args[3].IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            !int.TryParse(args[4], out var mode) || mode is < 0 or > 511) return 1;
        if (OperatingSystem.IsWindows()) return Windows(args[0], device, inode, args[3]) ? 0 : 1;
        if (OperatingSystem.IsMacOS()) return Mac(args[0], device, inode, args[3], mode) ? 0 : 1;
        return 1;
    }

    // Darwin 64-bit stat. Intel uses the versioned symbol for 64-bit inode numbers.
    [StructLayout(LayoutKind.Explicit, Size = 144)]
    struct Stat
    {
        [FieldOffset(0)] public uint Device;
        [FieldOffset(8)] public ulong Inode;
    }
    [DllImport("libSystem.B.dylib")] static extern int open(string path, int flags);
    [DllImport("libSystem.B.dylib")] static extern int fstat(int fd, out Stat stat);
    [DllImport("libSystem.B.dylib", EntryPoint = "fstat$INODE64")] static extern int fstat64(int fd, out Stat stat);
    [DllImport("libSystem.B.dylib")] static extern int mkdirat(int fd, string name, int mode);
    [DllImport("libSystem.B.dylib")] static extern int close(int fd);

    static bool Mac(string parent, ulong device, ulong inode, string name, int mode)
    {
        int fd = open(parent, 0x100000 | 0x100); // O_DIRECTORY | O_NOFOLLOW
        if (fd < 0) return false;
        try
        {
            Stat stat;
            int result = RuntimeInformation.ProcessArchitecture == Architecture.X64
                ? fstat64(fd, out stat) : fstat(fd, out stat);
            return result == 0 && stat.Device == device && stat.Inode == inode && mkdirat(fd, name, mode) == 0;
        }
        finally { close(fd); }
    }

    [StructLayout(LayoutKind.Explicit, Size = 52)]
    struct FileInfoByHandle
    {
        [FieldOffset(0)] public FileAttributes Attributes;
        [FieldOffset(28)] public uint Volume;
        [FieldOffset(44)] public uint IndexHigh;
        [FieldOffset(48)] public uint IndexLow;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct UnicodeString { public ushort Length, MaximumLength; public char* Buffer; }
    [StructLayout(LayoutKind.Sequential)]
    struct ObjectAttributes
    {
        public uint Length;
        public nint RootDirectory;
        public UnicodeString* ObjectName;
        public uint Attributes;
        public nint SecurityDescriptor, SecurityQualityOfService;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern SafeFileHandle CreateFileW(string path, uint access, uint share, nint security,
        uint disposition, uint flags, nint template);
    [DllImport("kernel32.dll")]
    static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInfoByHandle info);
    [DllImport("ntdll.dll")]
    static extern int NtCreateFile(out SafeFileHandle file, uint access, ref ObjectAttributes attributes,
        nint* status, nint size, uint fileAttributes, uint share, uint disposition, uint options, nint ea, uint eaSize);

    static bool Windows(string parent, ulong device, ulong inode, string name)
    {
        const uint backupSemantics = 0x02000000, openReparsePoint = 0x00200000, readAttributes = 0x80;
        using var root = CreateFileW(parent, readAttributes, 7, 0, 3, backupSemantics | openReparsePoint, 0);
        if (root.IsInvalid || !GetFileInformationByHandle(root, out var info) ||
            (info.Attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != FileAttributes.Directory ||
            info.Volume != device || (((ulong)info.IndexHigh << 32) | info.IndexLow) != inode ||
            name.Length > 255 || name.EndsWith('.') || name.EndsWith(' ')) return false;
        fixed (char* buffer = name)
        {
            ushort length = (ushort)(name.Length * 2);
            var leaf = new UnicodeString { Buffer = buffer, Length = length, MaximumLength = length };
            var attributes = new ObjectAttributes {
                Length = (uint)sizeof(ObjectAttributes), RootDirectory = root.DangerousGetHandle(),
                ObjectName = &leaf, Attributes = 0x40 // OBJ_CASE_INSENSITIVE
            };
            nint* status = stackalloc nint[2];
            // FILE_CREATE and FILE_DIRECTORY_FILE refuse any existing name, including a junction.
            int result = NtCreateFile(out var child, readAttributes, ref attributes, status, 0, 0, 7,
                2, 1 | openReparsePoint, 0, 0);
            using (child) return result == 0 && !child.IsInvalid;
        }
    }
}

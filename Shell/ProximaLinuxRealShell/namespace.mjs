/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Shared Linux namespace launcher for the local provider and HTTP server.
 * The host root is read-only inside the namespace. Only the workspace bind and
 * private scratch mounts are writable; there is no direct-host execution path.
 */
export const NAMESPACE_SETUP_SCRIPT = String.raw`
set -eu
root=$1
workspace=$2
cwd=$3
shift 3
mkdir -p "$root/usr" "$root/etc" "$root/proc" "$root/dev" "$root/sys" "$root/tmp" "$root/home" "$root/root" "$root/var" "$root/run" "$root/workspace"
mount --bind /usr "$root/usr"
mount -o remount,bind,ro "$root/usr"
ln -sfn usr/bin "$root/bin"
ln -sfn usr/lib "$root/lib"
ln -sfn usr/lib64 "$root/lib64"
ln -sfn usr/sbin "$root/sbin"
mount -t tmpfs tmpfs "$root/etc"
printf 'root:x:0:0:root:/root:/bin/sh\nuser:x:1000:1000:user:/home/user:/bin/sh\n' > "$root/etc/passwd"
printf 'root:x:0:\nuser:x:1000:\n' > "$root/etc/group"
printf '127.0.0.1 localhost\n::1 localhost ip6-localhost ip6-loopback\n' > "$root/etc/hosts"
printf 'nameserver 127.0.0.1\n' > "$root/etc/resolv.conf"
printf 'passwd: files\ngroup: files\nhosts: files dns\n' > "$root/etc/nsswitch.conf"
mount -t proc proc "$root/proc"
mount -t tmpfs tmpfs "$root/dev"
for device in zero full random urandom tty ptmx; do
  [ -e "/dev/$device" ] || continue
  touch "$root/dev/$device"
  mount --bind "/dev/$device" "$root/dev/$device"
done
# fd 0 is an already-open read/write host null descriptor inherited by the
# namespace. Opening it through procfs does not require mknod or device cgroup
# access inside the user namespace.
ln -sfn /proc/self/fd/0 "$root/dev/null"
ln -sfn /proc/self/fd "$root/dev/fd"
ln -sfn /proc/self/fd/0 "$root/dev/stdin"
ln -sfn /proc/self/fd/1 "$root/dev/stdout"
ln -sfn /proc/self/fd/2 "$root/dev/stderr"
mkdir -p "$root/dev/pts" "$root/dev/shm"
mount -t devpts devpts "$root/dev/pts"
mount -t tmpfs tmpfs "$root/dev/shm"
mount -t tmpfs tmpfs "$root/tmp"
mount -t tmpfs tmpfs "$root/home"
mount -t tmpfs tmpfs "$root/root"
mount -t tmpfs tmpfs "$root/var"
mount -t tmpfs tmpfs "$root/run"
mount --bind "$workspace" "$root/workspace"
mount -o remount,bind,ro /
for device in zero full random urandom tty ptmx; do
  [ -e "$root/dev/$device" ] || continue
  mount -o remount,bind,rw,dev "$root/dev/$device"
done
mount -o remount,bind,rw "$root/workspace"
cd "$root/workspace"
exec /usr/sbin/chroot "$root" /bin/sh -c 'cd "$1"; shift; exec "$@"' proxima-ns "$cwd" "$@"
`;

export function buildNamespaceArgs({ root, workspace, cwd, cmd, args, allowNetwork = false }) {
  return [
    "--user",
    "--map-root-user",
    "--mount",
    ...(allowNetwork ? [] : ["--net"]),
    "--pid",
    "--fork",
    "--kill-child=SIGKILL",
    "--propagation",
    "private",
    "/bin/sh",
    "-c",
    NAMESPACE_SETUP_SCRIPT,
    "proxima-namespace",
    root,
    workspace,
    cwd,
    cmd,
    ...args,
  ];
}

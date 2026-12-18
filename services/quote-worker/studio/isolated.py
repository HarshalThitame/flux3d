"""Ubuntu x86-64 only. Fail closed if Landlock or seccomp is unavailable."""
import ctypes as c
import errno
import os
import resource
import sys

SNAPS = ('gnome-46-2404', 'bambu-studio', 'mesa-2404')
BAMBU = '/snap/bambu-studio/current/opt/bambu-studio/bin/bambu-studio'


def restrict(work):
    libc = c.CDLL(None, use_errno=True)
    sec = c.CDLL('libseccomp.so.2')
    if os.uname().machine != 'x86_64' or libc.syscall(444, 0, 0, 1) < 3:
        raise RuntimeError('Landlock ABI 3 required')

    def check(value):
        if value < 0:
            raise OSError(c.get_errno(), 'Sandbox setup failed')
        return value

    check(libc.prctl(38, 1, 0, 0, 0))  # PR_SET_NO_NEW_PRIVS
    rights = (1 << 15) - 1  # all filesystem operations through TRUNCATE
    rules = check(libc.syscall(444, c.byref(c.c_uint64(rights)), 8, 0))

    def grant(path, mask):
        fd = os.open(path, os.O_PATH | os.O_CLOEXEC)
        try:
            rule = (c.c_uint64 * 2)(mask, fd)
            check(libc.syscall(445, rules, 1, c.byref(rule), 0))
        finally:
            os.close(fd)

    for path in ['/usr/lib', '/usr/share', '/etc/fonts', '/sys/devices/system/cpu',
                 *('/snap/' + s + '/current' for s in SNAPS)]:
        grant(path, 13)  # execute, read file, read directory
    for path in ['/etc/ld.so.cache', '/dev/urandom', '/proc/cpuinfo', '/proc/meminfo']:
        grant(path, 4)
    grant('/dev/null', 6)
    grant(work, rights & ~1)
    check(libc.syscall(446, rules, 0))
    os.close(rules)

    sec.seccomp_init.restype = c.c_void_p
    ctx = c.c_void_p(sec.seccomp_init(c.c_uint32(0x7fff0000)))
    if not ctx:
        raise RuntimeError('seccomp unavailable')
    for name in ('socket connect bind listen accept accept4 ptrace process_vm_readv '
                 'process_vm_writev pidfd_getfd pidfd_send_signal kill tkill '
                 'io_uring_setup bpf mount unshare setns keyctl add_key request_key '
                 'open_by_handle_at perf_event_open').split():
        number = check(sec.seccomp_syscall_resolve_name(name.encode()))
        check(sec.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0))
    check(sec.seccomp_load(ctx))
    sec.seccomp_release(ctx)
    for kind, limit in [(resource.RLIMIT_CORE, 0), (resource.RLIMIT_FSIZE, 512 << 20),
                        (resource.RLIMIT_CPU, 300)]:
        resource.setrlimit(kind, (limit, limit))


if __name__ == '__main__':
    home = os.getcwd()
    restrict(home)
    os.execve(BAMBU, [BAMBU, *sys.argv[1:]], {
        'HOME': home, 'TMPDIR': home, 'LANG': 'C.UTF-8',
        'LD_LIBRARY_PATH': ':'.join('/snap/' + s + '/current/usr/lib/x86_64-linux-gnu'
                                   for s in SNAPS),
    })

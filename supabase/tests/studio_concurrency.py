"""Run against the disposable, network-disabled flux6-multi database only."""
from concurrent.futures import ThreadPoolExecutor
import subprocess
import threading
import uuid


def sql(query):
    return subprocess.check_output([
        "docker", "exec", "flux6-multi", "psql", "-U", "postgres", "-XAtq",
        "-v", "ON_ERROR_STOP=1", "-c", "set role service_role; " + query
    ], text=True).strip()


def parallel(owners, account=False):
    gate = threading.Barrier(len(owners))
    def reserve(owner):
        gate.wait(timeout=10)
        if account:
            return sql(f"select public.studio_job_slot('{owner}', 'direct', '{uuid.uuid4()}')")
        return sql(f"select public.studio_guest_slot('{owner}', 'reserve', '{uuid.uuid4()}')")
    with ThreadPoolExecutor(len(owners)) as pool:
        return list(pool.map(reserve, owners))


if __name__ == "__main__":
    owners = [str(uuid.uuid4()) for _ in range(9)]
    ids = ",".join(f"'{owner}'" for owner in owners)
    try:
        for owner in owners:
            sql(f"insert into public.studio_guest_sessions(id,digest) values ('{owner}',encode(sha256('{owner}'::bytea),'hex'))")
        separate = parallel(owners[:8])
        shared = parallel([owners[-1]] * 8)
        registered = parallel([owners[-1]] * 8, account=True)
        print("registered", registered)
        assert registered.count("t") == 2 and registered.count("f") == 6
        print("independent", separate, "shared", shared)
        assert separate == ["t"] * 8
        assert shared.count("t") == 1 and shared.count("f") == 7
    finally:
        sql(f"delete from public.studio_job_slots where replace(owner_key,'guest:','') in ({ids})")
        sql(f"delete from public.studio_guest_sessions where id in ({ids})")

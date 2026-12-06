# Backups

A family archive is the one thing in this project that cannot be rebuilt from
the repository. Two things hold it: the **database** (people, relations,
memories, accounts) and the **uploaded photographs**. Both are backed up.

## What runs

The `backup` service in `docker-compose.yml` (script: `scripts/backup.sh`):

- takes a backup when the stack starts, and then every `BACKUP_EVERY_HOURS`
  (default **24**);
- writes into `./backups/` on the host:
  - `db-YYYYmmdd-HHMMSS.dump` — `pg_dump --format=custom`;
  - `uploads-YYYYmmdd-HHMMSS.tar.gz` — every uploaded photograph;
- checks each dump by reading it back (`pg_restore --list`) before keeping it;
- writes under a dot-name and renames only when complete, so a crash never
  leaves a half-written file that looks real;
- deletes files older than `BACKUP_KEEP_DAYS` (default **14**).

One on demand:

```bash
docker compose run --rm backup once
```

Both settings go in a root `.env` (gitignored), like the other compose
variables. `./backups/` is gitignored too: it is family data, not source.

## ⚠ Copy them off this machine

`./backups/` sits on the same disk as the database it protects. That survives a
mistaken delete or a bad migration; it does **not** survive the disk, the
laptop, or the server. Copy the folder somewhere else on a schedule — another
computer, an external drive, object storage (`rclone`, `aws s3 sync`, …).
The project does not choose the destination for you, but it will run your copy
command after every backup. Set `OFFSITE_COMMAND` (and `OFFSITE_APK`, the
Alpine packages it needs) in the root `.env`; it runs with `sh -c` and sees
`$DB_FILE`, `$UPLOADS_FILE` (empty when there are no photographs) and
`$BACKUP_DIR`. A failing copy is printed as **off-site copy FAILED** and
does not undo the local backup — watch `docker compose logs backup`.

```bash
# S3, Backblaze, Google Drive, … through rclone — settings in the environment
OFFSITE_APK=rclone
OFFSITE_COMMAND=rclone copy "$DB_FILE" remote:puong-backups/ && { [ -z "$UPLOADS_FILE" ] || rclone copy "$UPLOADS_FILE" remote:puong-backups/; }
# (pass RCLONE_CONFIG_REMOTE_TYPE, … to the backup service in docker-compose.yml)

# another machine over SSH
OFFSITE_APK="openssh-client rsync"
OFFSITE_COMMAND=rsync -e "ssh -i /keys/id -o StrictHostKeyChecking=yes" "$DB_FILE" $UPLOADS_FILE backup@host:/srv/puong/
```

Test it once with `docker compose run --rm backup once`; the last lines say
whether the copy worked. Encrypt before copying if the destination is not yours
alone: a backup contains every email address and every memory.

## Restoring

Stop the API first if anybody could be writing, and restore into the running
database. **This replaces what is there.**

Git Bash / WSL (asks you to type `restore` first):

```bash
docker compose stop api
scripts/restore.sh backups/db-20261206-020000.dump backups/uploads-20261206-020000.tar.gz
docker compose start api
```

PowerShell has trouble piping binary files, so on Windows use Git Bash for the
`pg_restore` step, or copy the file into the container and restore from there:

```powershell
docker compose stop api
docker cp backups\db-20261206-020000.dump (docker compose ps -q db):/tmp/restore.dump
docker compose exec db pg_restore -U puong -d puong --clean --if-exists --no-owner /tmp/restore.dump
docker compose start api
```

Photographs, if you have the archive:

```bash
docker compose exec -T api sh -c 'tar -xzf - -C /app/uploads' < backups/uploads-20261206-020000.tar.gz
```

Migrations are applied again when the API starts, so a dump taken before a
schema change restores cleanly onto a newer version of the code.

## Has it been tested?

Yes, in one specific way: a dump taken from the running stack was restored with
`pg_restore` into a scratch database, and the row counts of every main table
matched the live database. That is the same command `restore.sh` runs. The
script itself, with its confirmation prompt, has not been exercised end to end
against a live database. Rehearse a restore somewhere that does not matter
before you need one — a backup you have never restored is a hope, not a plan.

## What this does not cover

- **A second copy.** See above.
- **Point-in-time recovery.** This is a daily snapshot; anything entered after
  the last backup and before a failure is lost. For a family archive that is
  usually acceptable; if it is not, shorten `BACKUP_EVERY_HOURS`.
- **Encryption of the backup files.** They contain everything, including the
  encrypted two-step seeds. Protect the folder (and its copies) like the
  database itself.
- **Secrets.** `JWT_SECRET` and `TOTP_SECRET_KEY` live in the environment, not
  in the dump. Restoring onto a server with a *different* `TOTP_SECRET_KEY`
  (or, if that is unset, a different `JWT_SECRET`) means enrolled authenticator
  apps stop working — keep those values with the backups.

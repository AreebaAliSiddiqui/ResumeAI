# Data retention

The worker applies these periods every 15 minutes. **Nothing is deleted while it is down.**

| Data                                                                    | Kept for                             | Setting of the worker               |
| ----------------------------------------------------------------------- | ------------------------------------ | ----------------------------------- |
| Uploaded resume files                                                   | 24 hours                             | `UPLOAD_RETENTION_HOURS`            |
| Uploads that were never confirmed                                       | 25 hours                             | the same, plus an hour              |
| PDF and DOCX exports of a resume                                        | 30 days                              | `EXPORT_RETENTION_DAYS`             |
| ZIP with all data of an account                                         | 2 days. Its link works for one       | `ACCOUNT_EXPORT_RETENTION_DAYS`     |
| Quick Tailor results, with the job description, and other finished jobs | 90 days                              | `OUTPUT_RETENTION_DAYS`             |
| Resumes in the trash                                                    | 30 days                              | `DELETED_RESUME_RETENTION_DAYS`     |
| Expired sessions, codes and extension tokens                            | 1 day after they end                 | none                                |
| Everything else of an account                                           | Until the account is deleted         | none                                |
| Id of a deleted account, without any other detail                       | 210 days                             | `DELETED_ACCOUNT_ID_RETENTION_DAYS` |
| Database backups                                                        | 7 daily, 4 weekly and 6 monthly ones | `infra/scripts/backup-db.sh`        |

Waiting jobs are never deleted, whatever their age.

## Deleted accounts

The API deletes the files and rows of the account at once. An hour later, when no upload link works any
more, the worker looks once more in the folders of that account. Backups keep the account until they
expire, which is up to about 6 months. The privacy policy should say so.

## Check it

- Log of the worker: `Retention: deleted …` and `Cleaned up …` are normal. `will retry` means that storage
  refused. `failed` needs attention.
- This must return no row:

  ```sql
  SELECT id, purpose, expires_at FROM files WHERE expires_at < now() - interval '1 day';
  ```

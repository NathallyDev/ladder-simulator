import os
import random
import subprocess
from datetime import datetime, timedelta

# =========================
# CONFIGURAÇÕES
# =========================

START_DATE = datetime(2023, 1, 10)
END_DATE = datetime(2026, 8, 26)

COMMITS_PER_DAY_MIN = 1
COMMITS_PER_DAY_MAX = 1

FILE_NAME = "activity.txt"

# =========================


def git_commit(date, number):
    timestamp = date.strftime("%Y-%m-%dT%H:%M:%S")

    env = os.environ.copy()

    env["GIT_AUTHOR_DATE"] = timestamp
    env["GIT_COMMITTER_DATE"] = timestamp

    with open(FILE_NAME, "a", encoding="utf-8") as file:
        file.write(
            f"{timestamp} - commit {number}\n"
        )

    subprocess.run(
        ["git", "add", FILE_NAME],
        check=True
    )

    subprocess.run(
        [
            "git",
            "commit",
            "-m",
            f"update {date.strftime('%Y-%m-%d')} #{number}"
        ],
        env=env,
        check=True
    )


current_date = START_DATE

while current_date <= END_DATE:

    commits_today = random.randint(
        COMMITS_PER_DAY_MIN,
        COMMITS_PER_DAY_MAX
    )

    for i in range(commits_today):

        # horário aleatório entre 8h e 22h
        hour = random.randint(8, 22)
        minute = random.randint(0, 59)
        second = random.randint(0, 59)

        commit_date = current_date.replace(
            hour=hour,
            minute=minute,
            second=second
        )

        git_commit(
            commit_date,
            i + 1
        )

    current_date += timedelta(days=1)

print("Commits gerados.")
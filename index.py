import os
import random
import subprocess
from datetime import datetime, timedelta

# =========================
# CONFIGURAÇÕES
# =========================

START_DATE = datetime(2023, 1, 8)
END_DATE = datetime(2026, 8, 26)

MIN_COMMITS_PER_DAY = 0
MAX_COMMITS_PER_DAY = 4

FILE_NAME = "activity.txt"

# =========================


def create_commit(commit_date, commit_number):
    timestamp = commit_date.strftime("%Y-%m-%dT%H:%M:%S")

    env = os.environ.copy()
    env["GIT_AUTHOR_DATE"] = timestamp
    env["GIT_COMMITTER_DATE"] = timestamp

    with open(FILE_NAME, "a", encoding="utf-8") as file:
        file.write(
            f"{timestamp} | commit {commit_number}\n"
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
            f"update {commit_date.strftime('%Y-%m-%d')} #{commit_number}"
        ],
        env=env,
        check=True
    )


def main():
    current_date = START_DATE

    total_commits = 0
    active_days = 0

    while current_date <= END_DATE:

        commits_today = random.randint(
            MIN_COMMITS_PER_DAY,
            MAX_COMMITS_PER_DAY
        )

        if commits_today > 0:
            active_days += 1

        # Cria horários diferentes no mesmo dia
        times = []

        for _ in range(commits_today):
            hour = random.randint(8, 23)
            minute = random.randint(0, 59)
            second = random.randint(0, 59)

            commit_date = current_date.replace(
                hour=hour,
                minute=minute,
                second=second
            )

            times.append(commit_date)

        # Mantém os commits daquele dia em ordem cronológica
        times.sort()

        for index, commit_date in enumerate(times, start=1):

            create_commit(
                commit_date,
                index
            )

            total_commits += 1

            print(
                f"[+] {commit_date.strftime('%d/%m/%Y %H:%M:%S')}"
            )

        current_date += timedelta(days=1)

    print("\n==============================")
    print("GERAÇÃO CONCLUÍDA")
    print("==============================")

    print(f"Total de commits: {total_commits}")
    print(f"Dias com atividade: {active_days}")
    print(
        f"Período: "
        f"{START_DATE.strftime('%d/%m/%Y')} "
        f"até {END_DATE.strftime('%d/%m/%Y')}"
    )


if __name__ == "__main__":
    main()
#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

platform=$(uname -s)
case "$platform" in
    MINGW*|MSYS*) python=./.venv/Scripts/python.exe ;;
    *) python=./.venv/bin/python ;;
esac

if [[ ! -x "$python" ]]; then
    printf 'Create backend/.venv with a Python version supported by Django 6.1 first.\n' >&2
    exit 1
fi

packages=(
    openpyxl
    redis
    celery
    djangorestframework-simplejwt
    'psycopg[binary]'
    PyMuPDF
    Pillow
    tesseract
    langchain-openai
)

for package in "${packages[@]}"; do
    printf '\nInstalling %s\n' "$package"
    if [[ "$package" == tesseract ]]; then
        case "$platform" in
            MINGW*|MSYS*)
                winget.exe install --id tesseract-ocr.tesseract --exact --source winget
                ;;
            Darwin)
                brew update
                if brew list --versions tesseract >/dev/null; then
                    brew upgrade tesseract
                else
                    brew install tesseract
                fi
                ;;
            Linux)
                sudo apt-get update
                sudo apt-get install -y tesseract-ocr
                ;;
            *)
                printf 'Tesseract installation requires Git Bash on Windows, Homebrew on macOS, or APT on Linux.\n' >&2
                exit 1
                ;;
        esac
    else
        "$python" -m pip install --upgrade --constraint requirements.txt "$package"
    fi
done

"$python" -m pip check

# ResumeAI Deployment Guide (Legacy Prototype)

> This guide applies to the isolated Flask prototype relocated to `legacy/` (kept until P0.5 replaces it). Run commands from `legacy/` when operating or deploying the legacy app.

## Hosting
- Platform: PythonAnywhere
- Application URL: https://areebaali.pythonanywhere.com
- Project directory: `/home/AreebaAli/ResumeAI/ResumeAI`
- Virtual environment: `/home/AreebaAli/.virtualenvs/resumeai-env`
- Python version: 3.13.1

## Application Configuration
The Flask application loads environment variables with `python-dotenv`.

Configure these variables in the deployment environment:
- `GEMINI_API_KEY`: Google Gemini API key
- `FLASK_SECRET_KEY`: A strong, randomly generated Flask session secret

Keep secret values outside the Git repository. On PythonAnywhere, the WSGI configuration loads them from `/home/AreebaAli/.resumeai-secrets`. That file should have restricted permissions and must not be committed.

## Dependencies
Install the packages listed in `requirements.txt` into the deployment virtual environment.

## WSGI Configuration
The PythonAnywhere WSGI file loads the environment variables and imports the Flask application:

```python
from app import app as application
```

The WSGI configuration must also add the project directory to Python's import path before importing the application.

## File Storage
Uploaded PDFs and generated DOCX resumes are stored in:

`/home/AreebaAli/resumeai_uploads`

This directory is outside the source repository. Ensure the application can write to it.

## Deployment and Verification
1. Update the application code in the PythonAnywhere project directory.
2. Install any new dependencies in the configured virtual environment.
3. Review the PythonAnywhere error log if the application fails to start or process a resume.
4. Reload the web application after code or configuration changes.
5. Open the live application and submit a text-based PDF resume with a job description.
6. Verify that the generated resume is displayed and the DOCX download works.
7. Test invalid input and confirm that failures do not expose secrets or produce a misleading download.

## Security Notes
- Never commit API keys, session secrets, uploaded resumes, or generated resumes.
- Keep debug mode disabled in production.
- Treat uploaded resumes and job descriptions as private user data.

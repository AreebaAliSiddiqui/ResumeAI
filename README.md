# 📄 ResumeAI

**An AI-powered resume optimization tool built with Python, Flask, and Google's Gemini API.**

ResumeAI helps users tailor their existing resumes to a target job description. It extracts text from PDF resumes, uses Gemini to rewrite and prioritize relevant information, and generates a downloadable Microsoft Word document—all while instructing the AI to preserve factual accuracy.

🌐 **Live Demo:** [Try ResumeAI](https://areebaali.pythonanywhere.com)

📂 **GitHub Repository:** [AreebaAliSiddiqui/ResumeAI](https://github.com/AreebaAliSiddiqui/ResumeAI)

---

## ✨ Features

- 📄 Upload resumes in PDF format
- 🤖 AI-powered resume optimization using Google Gemini
- 🎯 Job-specific tailoring to emphasize relevant skills and experience
- ✍️ Grammar improvements and clearer resume content
- ⚖️ Truth-preserving rewriting instructions to discourage fabricated qualifications or achievements
- 📑 Extract text from multi-page PDFs
- ❌ Input validation and graceful handling of API and processing failures
- 📥 Download the generated resume as a DOCX document
- 🎨 Responsive user interface built with HTML, CSS, and JavaScript

## 🛠 Tech Stack

**Backend**
- Python
- Flask
- Google Gemini API
- PyPDF
- python-docx
- Werkzeug
- python-dotenv

**Frontend**
- HTML5
- CSS3
- JavaScript
- Jinja2 templates

**Deployment**
- PythonAnywhere
- WSGI
- Environment-based secret configuration

## ⚙️ How It Works

1. The user uploads a PDF resume.
2. PyPDF extracts text from the document.
3. The user provides a target job description.
4. A structured prompt containing the resume and job description is sent to Gemini.
5. Gemini rewrites the resume to emphasize relevant skills and experience while following instructions to preserve factual information.
6. The generated resume is displayed in the browser.
7. The user downloads the result as a DOCX file.

## 🧠 Prompt Engineering

ResumeAI uses structured prompting instead of a generic request to improve a resume.

The prompt defines the AI's role, supplies the candidate's resume and target job description, specifies the rewriting task, and establishes constraints for the output.

The instructions aim to:

- Avoid inventing experience, qualifications, or achievements
- Improve grammar and ATS compatibility
- Prioritize relevant skills and projects
- Preserve important education, certifications, and experience
- Return the result as plain text for document generation

AI-generated content should still be reviewed by the user before being submitted to an employer.

## 🛡 Error Handling and File Processing

The application includes safeguards for common processing failures:

- Validates uploaded file types and required form inputs
- Handles PDFs with no extractable text
- Catches Gemini API failures and empty responses
- Displays user-friendly error messages
- Generates a DOCX only after successful resume generation
- Uses unique output filenames and session-specific download references

## 🚀 Live Deployment

ResumeAI is deployed on PythonAnywhere.

**Try it here:** [https://areebaali.pythonanywhere.com](https://areebaali.pythonanywhere.com)

The deployment uses a Python virtual environment, a WSGI entry point, environment-based secrets, and a separate directory for uploaded and generated files.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the deployment configuration and verification steps.

## 📂 Project Structure

```text
ResumeAI/
├── static/
│   ├── site.css
│   └── script.js
├── templates/
│   └── index.html
├── app.py
├── requirements.txt
├── .gitignore
├── DEPLOYMENT.md
└── README.md
```

Uploaded resumes and generated documents are stored separately from the source code and are not intended to be committed to the repository.

## ▶️ Running Locally

### 1. Clone the repository

```bash
git clone https://github.com/AreebaAliSiddiqui/ResumeAI.git
cd ResumeAI
```

### 2. Create and activate a virtual environment

**Windows PowerShell**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS/Linux**

```bash
python -m venv .venv
source .venv/bin/activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure environment variables

Create a `.env` file in the project root:

```env
GEMINI_API_KEY=your_gemini_api_key
FLASK_SECRET_KEY=your_random_secret_key
```

Never commit `.env` or expose your API key or Flask secret in public code.

### 5. Run the application

```bash
python app.py
```

Open the local application at:

http://127.0.0.1:5000

## 💡 What I Learned

Building and deploying ResumeAI provided practical experience with:

- Flask application routing and request handling
- PDF uploads and text extraction
- Integrating an external generative AI API
- Structured prompt engineering
- Exception handling and input validation
- Dynamic HTML rendering with Jinja2
- DOCX document generation
- Environment variables and secret management
- WSGI-based deployment on PythonAnywhere
- Debugging and verifying a live web application

## 🔮 Future Improvements

Potential next steps include:

- Support for DOCX resume uploads
- Export to PDF
- Resume scoring and improvement suggestions
- Multiple resume templates
- Resume version history
- User authentication
- Dark mode

## 📜 License

MIT License.

Copyright (c) 2026 Areeba Ali Siddiqui.

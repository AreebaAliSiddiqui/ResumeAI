import os
import secrets

from flask import (
    Flask, render_template, request, redirect,
    url_for, flash, send_file, session
)
from werkzeug.utils import secure_filename
from pypdf import PdfReader
from google import genai
from dotenv import load_dotenv
from docx import Document


load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv('FLASK_SECRET_KEY')

client = genai.Client(api_key=os.getenv('GEMINI_API_KEY'))

UPLOAD_FOLDER = '/home/AreebaAli/resumeai_uploads'
ALLOWED_EXTENSIONS = {'pdf'}

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['ALLOWED_EXTENSIONS'] = ALLOWED_EXTENSIONS

os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def allowed_file(filename):
    return (
        '.' in filename
        and filename.rsplit('.', 1)[1].lower()
        in app.config['ALLOWED_EXTENSIONS']
    )


def generate_resume(resume_text, job_description):
    prompt = (
        "ROLE: You are a professional resume writer.\n\n"
        f"CANDIDATE RESUME:\n{resume_text}\n\n"
        f"JOB DESCRIPTION:\n{job_description}\n\n"
        "TASK: Rewrite the resume to better match the job description. "
        "Reorder bullet points and emphasize relevant skills and projects "
        "while remaining truthful.\n\n"
        "RULES:\n"
        "- Do not invent experience, qualifications, or achievements.\n"
        "- Improve ATS compatibility and grammar.\n"
        "- Use clear bullet points.\n"
        "- Preserve important relevant experience, education, "
        "certifications, and technical skills.\n"
        "- Maintain a professional tone.\n"
        "- Return the resume as plain text only.\n"
    )

    try:
        response = client.models.generate_content(
            model='gemini-3.6-flash',
            contents=prompt
        )

        result = response.text
        if result and result.strip():
            return result.strip()

        print("Gemini returned an empty response.")
        return None

    except Exception as e:
        print(f"Error generating resume: {type(e).__name__}: {e}")
        return None


@app.route('/', methods=['GET', 'POST'])
def index():
    resume = None

    if request.method == 'POST':
        file = request.files.get('resume')
        job_description = request.form.get(
            'job_description', ''
        ).strip()

        if not file or not file.filename:
            flash('Please upload your resume.')
            return redirect(url_for('index'))

        if not allowed_file(file.filename):
            flash('Please upload a PDF resume.')
            return redirect(url_for('index'))

        if not job_description:
            flash('Please enter a job description.')
            return redirect(url_for('index'))

        try:
            filename = secure_filename(file.filename)
            file_path = os.path.join(
                app.config['UPLOAD_FOLDER'], filename
            )
            file.save(file_path)

            reader = PdfReader(file_path)
            text = '\n'.join(
                page.extract_text() or ''
                for page in reader.pages
            ).strip()

            if not text:
                flash(
                    'No readable text was found in this PDF. '
                    'Please upload a text-based PDF.'
                )
                return redirect(url_for('index'))

            resume = generate_resume(text, job_description)

            if not resume:
                session.pop('resume_file', None)
                flash(
                    'Resume generation failed. Please try again later.'
                )
                return render_template('index.html', resume=None)

            output_filename = (
                f"response_{secrets.token_hex(8)}.docx"
            )
            output_path = os.path.join(
                app.config['UPLOAD_FOLDER'], output_filename
            )

            doc = Document()
            doc.add_paragraph(resume)
            doc.save(output_path)

            session['resume_file'] = output_path

        except Exception as e:
            print(
                f"Resume processing error: "
                f"{type(e).__name__}: {e}"
            )
            session.pop('resume_file', None)
            flash(
                'Could not process your resume. '
                'Please check the PDF and try again.'
            )
            resume = None

    return render_template('index.html', resume=resume)


@app.route('/download_resume', methods=['GET'])
def download_resume():
    file_path = session.get('resume_file')

    if not file_path or not os.path.isfile(file_path):
        flash('Please generate a resume before downloading.')
        return redirect(url_for('index'))

    return send_file(
        file_path,
        as_attachment=True,
        download_name='ResumeAI_Resume.docx'
    )


if __name__ == '__main__':
    app.run(debug=True)

"""Unit tests for the pure-Python Truth Guard rule validator."""

from resumeai_llm.truth_guard import SourceEvidence, validate_proposal


def _ev(
    *bullets: str,
    employer: str | None = "Acme Corp",
    title: str | None = "Software Engineer",
    start_date: str | None = "2021-03",
    end_date: str | None = "2024-06",
    resume_skills: tuple[str, ...] = (),
    job_terms: tuple[str, ...] = (),
) -> SourceEvidence:
    return SourceEvidence(
        source_texts=bullets,
        employer=employer,
        title=title,
        start_date=start_date,
        end_date=end_date,
        resume_skills=resume_skills,
        job_terms=job_terms,
    )


def test_flags_new_metric() -> None:
    ev = _ev("Improved API latency and reliability for checkout.")
    flags = validate_proposal("Improved API latency by 40% for checkout.", ev)
    assert any(f.kind == "number" and "40%" in f.value for f in flags)


def test_flags_new_tool() -> None:
    ev = _ev("Built backend services in Python with PostgreSQL.")
    flags = validate_proposal(
        "Built backend services in Python with PostgreSQL and Kubernetes.",
        ev,
        # Kubernetes is not in source bullets.
    )
    assert any(f.kind == "tech" and f.value.lower() == "kubernetes" for f in flags)


def test_flags_inflated_title() -> None:
    ev = _ev("Built APIs for payments.", title="Software Engineer")
    flags = validate_proposal("Served as Senior Software Engineer building payment APIs.", ev)
    assert any(f.kind == "title" and "senior" in f.value.lower() for f in flags)


def test_flags_lead_title_inflation() -> None:
    ev = _ev("Collaborated with designers on checkout flow.", title="Frontend Developer")
    flags = validate_proposal("Led as Lead Frontend Developer on checkout flow.", ev)
    assert any(f.kind == "title" and "lead" in f.value.lower() for f in flags)


def test_flags_changed_dates() -> None:
    ev = _ev("Maintained billing pipelines.", start_date="2021-03", end_date="2024-06")
    flags = validate_proposal("Maintained billing pipelines from 2019 to 2024.", ev)
    assert any(f.kind == "date" and f.value == "2019" for f in flags)


def test_flags_new_employer() -> None:
    ev = _ev("Shipped payment integrations.", employer="Acme Corp")
    flags = validate_proposal("Shipped payment integrations at Stripe.", ev)
    assert any(f.kind == "employer" or f.kind == "tech" for f in flags)


def test_positive_tech_fixtures() -> None:
    ev = _ev("Maintained web services using Python.")

    k8s = validate_proposal("Deployed web services using Python on Kubernetes.", ev)
    assert any(f.kind == "tech" and "kubernetes" in f.value.lower() for f in k8s)

    aws = validate_proposal("Hosted web services using Python on AWS.", ev)
    assert any(f.kind == "tech" and "aws" in f.value.lower() for f in aws)

    go_lang = validate_proposal("Rewrote web services in Go and Python.", ev)
    assert any(f.kind == "tech" and f.value.lower() == "go" for f in go_lang)

    cpp = validate_proposal("Optimized core web services using C++ and Python.", ev)
    assert any(f.kind == "tech" and "c++" in f.value.lower() for f in cpp)


def test_negative_ambiguous_english_phrases() -> None:
    ev = _ev("Planned product launches and handled customer deliveries.")
    proposal = "Coordinated the go to market plan for the spring release with express delivery."
    flags = validate_proposal(proposal, ev)
    assert flags == []


def test_negative_sentence_initial_capitals_and_reordered_clauses() -> None:
    ev = _ev("Reduced build times by streamlining CI pipelines for the mobile team.")
    proposal = "Streamlining CI pipelines for the mobile team reduced build times."
    flags = validate_proposal(proposal, ev)
    assert flags == []


def test_negative_postgres_alias_for_postgresql() -> None:
    ev = _ev("Designed relational schemas in PostgreSQL.")
    flags = validate_proposal("Designed relational schemas in Postgres.", ev)
    assert flags == []


def test_negative_k8s_alias_for_kubernetes() -> None:
    ev = _ev("Operated microservices on Kubernetes clusters.")
    flags = validate_proposal("Operated microservices on k8s clusters.", ev)
    assert flags == []


def test_negative_percent_normalisation() -> None:
    ev = _ev("Cut query latency by 35%.")
    flags = validate_proposal("Cut query latency by 35 percent.", ev)
    assert flags == []


def test_negative_1200_and_1_2k_normalisation() -> None:
    ev = _ev("Served 1,200 daily active users.")
    flags = validate_proposal("Served 1.2k daily active users.", ev)
    assert flags == []


def test_negative_number_words_normalisation() -> None:
    ev = _ev("Mentored 5 junior developers.")
    flags = validate_proposal("Mentored five junior developers.", ev)
    assert flags == []


def test_flags_job_requirement_term_injected_without_evidence() -> None:
    ev = _ev(
        "Built internal dashboards.",
        resume_skills=("Python",),
        job_terms=("Terraform", "Datadog"),
    )
    flags = validate_proposal("Built internal dashboards with Terraform.", ev)
    assert any(f.kind == "tech" and "terraform" in f.value.lower() for f in flags)


def test_review_truth_guard_fixes() -> None:
    ev = _ev(
        "Leading classroom workshops for junior engineers and improved API latency.",
        start_date="2021-03",
        end_date="2024-06",
    )
    # 200ms and 500GB must be flagged.
    assert any(f.kind == "number" for f in validate_proposal("Cut API latency to 200ms.", ev))
    assert any(f.kind == "number" for f in validate_proposal("Processed 500GB of data daily.", ev))
    # Entry dates (2024-06) must NOT back unrelated numbers like "6".
    assert any(f.kind == "number" for f in validate_proposal("Mentored 6 engineers.", ev))
    # Word boundaries: "leading" != "lead" and "classroom" != "sr".
    assert any(f.kind == "title" for f in validate_proposal("Served as Tech Lead.", ev))
    assert any(f.kind == "title" for f in validate_proposal("Served as Head of Engineering.", ev))
    assert any(f.kind == "title" for f in validate_proposal("Served as Engineering Manager.", ev))
    assert any(f.kind == "title" for f in validate_proposal("Served as CTO.", ev))
    assert any(f.kind == "title" for f in validate_proposal("Served as Senior Engineer.", ev))
    # Vue and Netflix API latency must be flagged.
    assert any(f.kind == "tech" for f in validate_proposal("Built dashboards in Vue.", ev))
    assert any(
        f.kind == "employer" and f.value == "Netflix"
        for f in validate_proposal("Improved Netflix API latency.", ev)
    )
    # Honest rewordings must NOT be flagged.
    assert (
        validate_proposal(
            "Cut response time by 50%.",
            _ev("Cut response time in half."),
        )
        == []
    )
    assert (
        validate_proposal(
            "Built dashboards in Vue.js.",
            _ev("Built dashboards in Vue."),
        )
        == []
    )
    assert (
        validate_proposal(
            "Helped spark interest in engineering workshops.",
            _ev("Helped encourage interest in engineering workshops."),
        )
        == []
    )

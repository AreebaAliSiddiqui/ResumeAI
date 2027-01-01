// Auto-generated from apps/api/openapi.json. Do not edit manually.

export interface paths {
    "/healthz": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness check */
        get: operations["healthz_healthz_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/readyz": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Readiness check */
        get: operations["readyz_readyz_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Permanently delete user account and all associated data */
        delete: operations["delete_account_v1_account_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request account data export ZIP */
        post: operations["request_export_v1_account_export_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get authenticated user profile */
        get: operations["read_me_v1_account_me_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update profile */
        patch: operations["update_me_v1_account_me_patch"];
        trace?: never;
    };
    "/v1/account/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List active sessions */
        get: operations["get_sessions_v1_account_sessions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account/sessions/{session_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoke an active session */
        delete: operations["delete_session_v1_account_sessions__session_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/abuse-flags": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Accounts to look at */
        get: operations["get_abuse_flags_v1_admin_abuse_flags_get"];
        put?: never;
        /** Flag an account */
        post: operations["post_abuse_flag_v1_admin_abuse_flags_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/abuse-flags/{flag_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Close or reopen */
        patch: operations["patch_abuse_flag_v1_admin_abuse_flags__flag_id__patch"];
        trace?: never;
    };
    "/v1/admin/announcement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Publish a banner */
        put: operations["put_announcement_v1_admin_announcement_put"];
        post?: never;
        /** Remove the banner */
        delete: operations["delete_announcement_v1_admin_announcement_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/audit-events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Audit log, newest first */
        get: operations["get_audit_events_v1_admin_audit_events_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/feature-flags": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** All feature flags */
        get: operations["get_feature_flags_v1_admin_feature_flags_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/feature-flags/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Create or change a flag */
        put: operations["put_feature_flag_v1_admin_feature_flags__key__put"];
        post?: never;
        /** Delete a flag */
        delete: operations["delete_feature_flag_v1_admin_feature_flags__key__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/feedback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What users sent */
        get: operations["get_feedback_v1_admin_feedback_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/feedback/{feedback_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change the status */
        patch: operations["patch_feedback_v1_admin_feedback__feedback_id__patch"];
        trace?: never;
    };
    "/v1/admin/providers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** LLM health and latency */
        get: operations["get_providers_v1_admin_providers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/queue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Background jobs, newest first */
        get: operations["get_queue_v1_admin_queue_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/usage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Totals and AI runs per day */
        get: operations["get_usage_v1_admin_usage_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Find users */
        get: operations["get_users_v1_admin_users_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{user_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Give or take the admin role */
        patch: operations["patch_user_v1_admin_users__user_id__patch"];
        trace?: never;
    };
    "/v1/ai/usage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** AI runs used and left today */
        get: operations["read_ai_usage_v1_ai_usage_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/announcement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The current announcement, if there is one. Public. */
        get: operations["get_announcement_v1_announcement_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/applications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List tracked applications */
        get: operations["get_applications_v1_applications_get"];
        put?: never;
        /** Track an application for a saved job */
        post: operations["post_application_v1_applications_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/applications/contacts/{contact_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Edit a contact */
        put: operations["put_contact_v1_applications_contacts__contact_id__put"];
        post?: never;
        /** Delete a contact */
        delete: operations["remove_contact_v1_applications_contacts__contact_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/applications/notes/{note_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Edit a note */
        put: operations["put_note_v1_applications_notes__note_id__put"];
        post?: never;
        /** Delete a note */
        delete: operations["remove_note_v1_applications_notes__note_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/applications/stats": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Applications sent and response rate */
        get: operations["get_application_stats_v1_applications_stats_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/applications/{application_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** An application with its resume, letter, contacts and notes */
        get: operations["get_application_v1_applications__application_id__get"];
        put?: never;
        post?: never;
        /** Delete an application with its contacts and notes */
        delete: operations["remove_application_v1_applications__application_id__delete"];
        options?: never;
        head?: never;
        /** Move or edit an application */
        patch: operations["patch_application_v1_applications__application_id__patch"];
        trace?: never;
    };
    "/v1/applications/{application_id}/contacts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add a contact */
        post: operations["post_contact_v1_applications__application_id__contacts_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/applications/{application_id}/notes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add a note */
        post: operations["post_note_v1_applications__application_id__notes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bullets/rewrite": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Suggest rewrites of one bullet, checked by Truth Guard */
        post: operations["post_rewrite_bullet_v1_bullets_rewrite_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bullets/score": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Score resume bullets, optionally against a saved job */
        post: operations["post_score_bullets_v1_bullets_score_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extension/codes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve the extension and get a one-time code for it */
        post: operations["post_code_v1_extension_codes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extension/connections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the browsers connected through the extension */
        get: operations["get_connections_v1_extension_connections_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extension/connections/{connection_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Disconnect a browser */
        delete: operations["delete_connection_v1_extension_connections__connection_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extension/jobs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Save a job from the extension, with the same import as POST /v1/jobs */
        post: operations["post_job_v1_extension_jobs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extension/token": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Exchange a one-time code for a token that can only save jobs */
        post: operations["post_token_v1_extension_token_post"];
        /** Revoke the extension token that signs this request */
        delete: operations["delete_token_v1_extension_token_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/facts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the fact bank */
        get: operations["get_facts_v1_facts_get"];
        put?: never;
        /** Add a fact */
        post: operations["post_fact_v1_facts_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/facts/bullets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Write bullets from facts, checked by Truth Guard */
        post: operations["post_fact_bullets_v1_facts_bullets_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/facts/{fact_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a fact */
        delete: operations["remove_fact_v1_facts__fact_id__delete"];
        options?: never;
        head?: never;
        /** Edit a fact */
        patch: operations["patch_fact_v1_facts__fact_id__patch"];
        trace?: never;
    };
    "/v1/feature-flags/{flag_key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Evaluate feature flag */
        get: operations["get_feature_flag_v1_feature_flags__flag_key__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/feedback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Send feedback to the admins */
        post: operations["post_feedback_v1_feedback_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/interview-questions/{question_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete an interview question */
        delete: operations["remove_question_v1_interview_questions__question_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/interview-questions/{question_id}/draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Draft a STAR answer from the fact bank, checked by Truth Guard */
        post: operations["post_draft_v1_interview_questions__question_id__draft_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/interview-questions/{question_id}/rating": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Save how a practice round went */
        post: operations["post_rating_v1_interview_questions__question_id__rating_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List and search saved target job postings */
        get: operations["list_jobs_v1_jobs_get"];
        put?: never;
        /** Create a job posting from pasted text or URL and extract requirements */
        post: operations["create_job_v1_jobs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/fetch-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Fetch and clean a public job posting URL with SSRF protection and trafilatura */
        post: operations["fetch_job_from_url_v1_jobs_fetch_url_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fetch a saved job posting and its extracted requirements */
        get: operations["read_job_v1_jobs__job_id__get"];
        /** Update a saved job posting and refresh requirements/embeddings if description changed */
        put: operations["update_job_v1_jobs__job_id__put"];
        post?: never;
        /** Delete a saved job posting and its embeddings/match analyses */
        delete: operations["delete_job_v1_jobs__job_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{job_id}/interview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Interview questions of a saved job, with answers and progress */
        get: operations["get_interview_v1_jobs__job_id__interview_get"];
        put?: never;
        /** Write questions for requirements that have none yet */
        post: operations["post_interview_v1_jobs__job_id__interview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{job_id}/letters": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Letters of a saved job, and the resumes they can be based on */
        get: operations["get_letters_v1_jobs__job_id__letters_get"];
        put?: never;
        /** Write a cover letter or recruiter message, checked by Truth Guard */
        post: operations["post_letter_v1_jobs__job_id__letters_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{job_id}/match": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fetch saved Match Radar analysis for a job and resume pair */
        get: operations["read_job_match_v1_jobs__job_id__match_get"];
        put?: never;
        /** Run Match Radar comparing a saved job against a resume */
        post: operations["match_job_to_resume_v1_jobs__job_id__match_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/letters/{letter_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Save an edited letter */
        put: operations["put_letter_v1_letters__letter_id__put"];
        post?: never;
        /** Delete a letter */
        delete: operations["remove_letter_v1_letters__letter_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/letters/{letter_id}/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check a letter with Truth Guard after an edit */
        post: operations["post_check_v1_letters__letter_id__check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/letters/{letter_id}/exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Export a cover letter that passed Truth Guard as PDF or DOCX */
        post: operations["post_export_v1_letters__letter_id__exports_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/letters/{letter_id}/exports/{export_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get the status and download link of a cover letter export */
        get: operations["get_export_v1_letters__letter_id__exports__export_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/letters/{letter_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Render a cover letter in the design of its resume */
        get: operations["get_preview_v1_letters__letter_id__preview_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Newest notifications and unread count */
        get: operations["get_notifications_v1_notifications_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Notification preferences */
        get: operations["get_preferences_v1_notifications_preferences_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change notification preferences */
        patch: operations["patch_preferences_v1_notifications_preferences_patch"];
        trace?: never;
    };
    "/v1/notifications/read-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mark everything as read */
        post: operations["post_read_all_v1_notifications_read_all_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/unsubscribe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Open the unsubscribe page, without changing anything */
        get: operations["open_unsubscribe_page_v1_notifications_unsubscribe_get"];
        put?: never;
        /** Stop one type of email, with the signed token from that email (RFC 8058) */
        post: operations["post_unsubscribe_v1_notifications_unsubscribe_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/{notification_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Mark a notification as read or unread */
        patch: operations["patch_notification_v1_notifications__notification_id__patch"];
        trace?: never;
    };
    "/v1/onboarding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Tour progress and tips */
        get: operations["get_onboarding_v1_onboarding_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Save tour progress */
        patch: operations["patch_onboarding_v1_onboarding_patch"];
        trace?: never;
    };
    "/v1/onboarding/sample-resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add a made-up resume to try things out with */
        post: operations["post_sample_resume_v1_onboarding_sample_resume_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/shares/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a shared resume without signing in */
        get: operations["get_shared_resume_v1_public_shares__slug__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/shares/{slug}/pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download a shared resume as PDF */
        get: operations["get_shared_pdf_v1_public_shares__slug__pdf_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/shares/{slug}/unlock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Exchange the password of a share link for a token */
        post: operations["post_unlock_v1_public_shares__slug__unlock_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/render/fonts/{filename}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fetch a font used by the resume templates */
        get: operations["read_font_v1_render_fonts__filename__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/render/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Render unsaved resume content as HTML pages */
        post: operations["preview_resume_v1_render_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List authenticated user's resumes */
        get: operations["get_resumes_v1_resumes_get"];
        put?: never;
        /** Create a new structured resume or start blank */
        post: operations["create_new_resume_v1_resumes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Import a resume from PDF, scanned PDF, DOCX, LinkedIn export ZIP, or TXT */
        post: operations["import_resume_upload_v1_resumes_import_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/import/text": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Import a resume from pasted plain text */
        post: operations["import_pasted_resume_v1_resumes_import_text_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fetch a resume with structured content, source text, and confidence scores */
        get: operations["read_resume_v1_resumes__resume_id__get"];
        /** Save a resume with optimistic concurrency version checking */
        put: operations["save_resume_v1_resumes__resume_id__put"];
        post?: never;
        /** Soft-delete a resume (can be restored via /restore) */
        delete: operations["remove_resume_v1_resumes__resume_id__delete"];
        options?: never;
        head?: never;
        /** Rename a resume */
        patch: operations["rename_resume_endpoint_v1_resumes__resume_id__patch"];
        trace?: never;
    };
    "/v1/resumes/{resume_id}/download/{text_format}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download the saved resume as plain text or JSON Resume */
        get: operations["download_text_v1_resumes__resume_id__download__text_format__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/duplicate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Duplicate a resume into a new draft */
        post: operations["duplicate_resume_endpoint_v1_resumes__resume_id__duplicate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Export the saved resume as PDF, DOCX or a thumbnail */
        post: operations["start_export_v1_resumes__resume_id__exports_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/exports/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get the status and download link of an export */
        get: operations["read_export_v1_resumes__resume_id__exports__job_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/exports/{job_id}/ats": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Re-parse an exported PDF like an applicant tracking system */
        get: operations["read_ats_report_v1_resumes__resume_id__exports__job_id__ats_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Restore a soft-deleted resume and its version history */
        post: operations["restore_resume_endpoint_v1_resumes__resume_id__restore_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/share-links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the share links of a resume */
        get: operations["get_share_links_v1_resumes__resume_id__share_links_get"];
        put?: never;
        /** Create a public link to a resume */
        post: operations["post_share_link_v1_resumes__resume_id__share_links_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List immutable version snapshots for a resume */
        get: operations["get_versions_v1_resumes__resume_id__versions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/resumes/{resume_id}/versions/{version}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fetch a specific immutable resume version snapshot */
        get: operations["read_version_v1_resumes__resume_id__versions__version__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/share-links/{link_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoke a share link immediately */
        delete: operations["delete_share_link_v1_share_links__link_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/jobs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Quick Tailor jobs and signed outputs */
        get: operations["get_tailor_jobs_v1_tailor_jobs_get"];
        put?: never;
        /** Create and queue a Quick Tailor job */
        post: operations["start_tailor_job_v1_tailor_jobs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/jobs/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Quick Tailor job status and signed outputs */
        get: operations["read_tailor_job_v1_tailor_jobs__job_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/jobs/{job_id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Stream Quick Tailor job progress over Server-Sent Events */
        get: operations["stream_tailor_job_events_v1_tailor_jobs__job_id__events_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/jobs/{job_id}/privacy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Show the redacted text that a Quick Tailor job sent to the AI provider */
        get: operations["read_tailor_privacy_v1_tailor_jobs__job_id__privacy_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/jobs/{job_id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Retry a failed Quick Tailor job */
        post: operations["retry_job_v1_tailor_jobs__job_id__retry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the current user's tailor runs */
        get: operations["get_all_tailor_runs_v1_tailor_runs_get"];
        put?: never;
        /** Create and queue a structured tailor run */
        post: operations["start_tailor_run_v1_tailor_runs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get a tailor run with snapshot, proposals, and Truth Guard flags */
        get: operations["read_tailor_run_v1_tailor_runs__run_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}/decisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Apply a decision, edit, flag confirmation, bulk action, or undo */
        post: operations["post_tailor_run_decision_v1_tailor_runs__run_id__decisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Stream tailor run progress over Server-Sent Events */
        get: operations["stream_tailor_run_events_v1_tailor_runs__run_id__events_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}/privacy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Show the redacted text sent to the AI provider for a tailor run */
        get: operations["read_tailor_run_privacy_v1_tailor_runs__run_id__privacy_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Retry a failed tailor run */
        post: operations["post_retry_tailor_run_v1_tailor_runs__run_id__retry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}/save": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Atomically save a verified tailor run as a new resume */
        post: operations["post_save_tailor_run_v1_tailor_runs__run_id__save_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tailor/runs/{run_id}/semantic-check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Re-run the semantic Truth Guard check for a proposal */
        post: operations["post_retry_semantic_check_v1_tailor_runs__run_id__semantic_check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List available resume templates */
        get: operations["get_templates_v1_templates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List authenticated user's confirmed uploads */
        get: operations["list_uploads_v1_uploads_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/uploads/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm an uploaded resume after validating magic bytes and size */
        post: operations["confirm_uploaded_file_v1_uploads_confirm_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/uploads/presign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Issue a signed upload URL for a PDF or DOCX resume */
        post: operations["presign_upload_v1_uploads_presign_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/version-tree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Resumes with the resume they came from */
        get: operations["get_version_tree_v1_version_tree_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/version-tree/compare": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Compare any two saved versions */
        get: operations["compare_versions_v1_version_tree_compare_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/version-tree/promotions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Copy one bullet of a tailored resume to its master */
        post: operations["post_promotion_v1_version_tree_promotions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AbuseFlagPage */
        AbuseFlagPage: {
            /** Items */
            items: components["schemas"]["AdminAbuseFlag"][];
            /** Total */
            total: number;
        };
        /**
         * AccountProfile
         * @description Authenticated user profile and linked providers.
         */
        AccountProfile: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Email */
            email: string;
            /** Email Verified */
            email_verified: boolean;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Providers */
            providers: string[];
            /** Two Factor Enabled */
            two_factor_enabled: boolean;
        };
        /** AdminAbuseFlag */
        AdminAbuseFlag: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Detail */
            detail: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Kind */
            kind: string;
            /**
             * Status
             * @enum {string}
             */
            status: "open" | "resolved" | "dismissed";
            /** User Email */
            user_email: string;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** AdminAuditEvent */
        AdminAuditEvent: {
            /** Action */
            action: string;
            /**
             * Actor Email
             * @description Empty once the account is deleted.
             */
            actor_email: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Metadata */
            metadata: {
                [key: string]: unknown;
            } | null;
            /** Resource Id */
            resource_id: string | null;
            /** Resource Type */
            resource_type: string;
        };
        /** AdminFeatureFlag */
        AdminFeatureFlag: {
            /** Description */
            description: string | null;
            /** Enabled */
            enabled: boolean;
            /** Key */
            key: string;
            /** Rollout Percentage */
            rollout_percentage: number;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** AdminFeedback */
        AdminFeedback: {
            /**
             * Category
             * @enum {string}
             */
            category: "bug" | "idea" | "question" | "other";
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Message */
            message: string;
            /** Page */
            page: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "new" | "reviewed" | "closed";
            /** User Email */
            user_email: string;
        };
        /** AdminUser */
        AdminUser: {
            /**
             * Ai Runs
             * @description AI runs in the last 7 days, including today.
             */
            ai_runs: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Email */
            email: string;
            /** Email Verified */
            email_verified: boolean;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Open Flags */
            open_flags: number;
            /** Resumes */
            resumes: number;
            /**
             * Role
             * @enum {string}
             */
            role: "user" | "admin";
        };
        /** AdminUserPage */
        AdminUserPage: {
            /** Items */
            items: components["schemas"]["AdminUser"][];
            /** Total */
            total: number;
        };
        /**
         * AiUsageResponse
         * @description AI runs used today and when the count starts again.
         */
        AiUsageResponse: {
            /** Limit */
            limit: number;
            /** Remaining */
            remaining: number;
            /**
             * Resets At
             * Format: date-time
             */
            resets_at: string;
            /** Used */
            used: number;
        };
        /** AnnouncementResponse */
        AnnouncementResponse: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Ends At */
            ends_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Message */
            message: string;
            /**
             * Tone
             * @enum {string}
             */
            tone: "info" | "warning";
        };
        /** ApplicationDetail */
        ApplicationDetail: {
            /** Applied At */
            applied_at: string | null;
            /** Contacts */
            contacts: components["schemas"]["ContactResponse"][];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Follow Up On */
            follow_up_on: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Job Company */
            job_company: string | null;
            /** Job Location */
            job_location: string | null;
            /**
             * Job Posting Id
             * @description Empty once the job is deleted.
             */
            job_posting_id: string | null;
            /** Job Title */
            job_title: string;
            /** Job Url */
            job_url: string | null;
            letter: components["schemas"]["ApplicationLetter"] | null;
            /** Notes */
            notes: components["schemas"]["NoteResponse"][];
            /** Responded At */
            responded_at: string | null;
            resume: components["schemas"]["ApplicationResume"] | null;
            /** Revision */
            revision: number;
            /** Salary Currency */
            salary_currency: string | null;
            /** Salary Max */
            salary_max: number | null;
            /** Salary Min */
            salary_min: number | null;
            /** Salary Period */
            salary_period: ("year" | "month" | "day" | "hour") | null;
            /**
             * Status
             * @enum {string}
             */
            status: "saved" | "applied" | "interview" | "offer" | "rejected";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** ApplicationLetter */
        ApplicationLetter: {
            /**
             * Source
             * @description ``snapshot`` is the text at the time of applying.
             * @enum {string}
             */
            source: "snapshot" | "current";
            /** Text */
            text: string;
        };
        /**
         * ApplicationResume
         * @description The resume version that was sent. The IDs are empty once the resume is deleted.
         */
        ApplicationResume: {
            /** Resume Id */
            resume_id: string | null;
            /** Title */
            title: string;
            /** Version */
            version: number;
            /** Version Id */
            version_id: string | null;
        };
        /** ApplicationStats */
        ApplicationStats: {
            /**
             * Applied
             * @description Every application that was ever sent.
             */
            applied: number;
            /**
             * Responded
             * @description Sent applications that got any response.
             */
            responded: number;
            /**
             * Response Rate
             * @description From 0 to 1. Empty before the first.
             */
            response_rate: number | null;
            /**
             * Weeks
             * @description The last 12 weeks, oldest first.
             */
            weeks: components["schemas"]["WeekStats"][];
        };
        /**
         * ApplicationSummary
         * @description What a card or a row in the list shows.
         */
        ApplicationSummary: {
            /** Applied At */
            applied_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Follow Up On */
            follow_up_on: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Job Company */
            job_company: string | null;
            /**
             * Job Posting Id
             * @description Empty once the job is deleted.
             */
            job_posting_id: string | null;
            /** Job Title */
            job_title: string;
            /** Responded At */
            responded_at: string | null;
            /** Revision */
            revision: number;
            /** Salary Currency */
            salary_currency: string | null;
            /** Salary Max */
            salary_max: number | null;
            /** Salary Min */
            salary_min: number | null;
            /** Salary Period */
            salary_period: ("year" | "month" | "day" | "hour") | null;
            /**
             * Status
             * @enum {string}
             */
            status: "saved" | "applied" | "interview" | "offer" | "rejected";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * AtsField
         * @description What the resume says, and what was read back from the PDF.
         */
        AtsField: {
            /** Expected */
            expected: string;
            /** Extracted */
            extracted?: string | null;
            /** Key */
            key: string;
            /** Label */
            label: string;
            /**
             * Status
             * @enum {string}
             */
            status: "found" | "unclear" | "missing";
        };
        /**
         * AtsFlag
         * @description One formatting problem that can stop a parser from reading the resume.
         */
        AtsFlag: {
            /** Examples */
            examples?: string[];
            /**
             * Kind
             * @enum {string}
             */
            kind: "no_text" | "multi_column" | "table" | "header_footer" | "image" | "icon" | "missing_field";
            /** Message */
            message: string;
            /** Pages */
            pages?: number[];
            /**
             * Penalty
             * @description Points taken off the score.
             */
            penalty: number;
            /** Title */
            title: string;
        };
        /**
         * AtsReport
         * @description ATS Lens result for one exported PDF.
         */
        AtsReport: {
            /** Fields */
            fields: components["schemas"]["AtsField"][];
            /** Flags */
            flags: components["schemas"]["AtsFlag"][];
            /**
             * Lines
             * @description Text lines in the order a parser reads them.
             */
            lines: components["schemas"]["AtsTextLine"][];
            /** Page Count */
            page_count: number;
            /** Score */
            score: number;
            /**
             * Truncated
             * @description The PDF has more pages or lines than were checked.
             */
            truncated: boolean;
        };
        /** AtsTextLine */
        AtsTextLine: {
            /** Page */
            page: number;
            /** Text */
            text: string;
        };
        /** AuditPage */
        AuditPage: {
            /** Items */
            items: components["schemas"]["AdminAuditEvent"][];
            /** Total */
            total: number;
        };
        /**
         * BasicsSection
         * @description JSON Resume-compatible candidate header & summary section.
         */
        BasicsSection: {
            /** Email */
            email?: string | null;
            /** Label */
            label?: string | null;
            location?: components["schemas"]["LocationInfo"];
            /**
             * Name
             * @default
             */
            name: string;
            /** Phone */
            phone?: string | null;
            /** Profiles */
            profiles?: components["schemas"]["SocialProfile"][];
            /** Summary */
            summary?: string | null;
            /** Url */
            url?: string | null;
        };
        /** Body_import_resume_upload_v1_resumes_import_post */
        Body_import_resume_upload_v1_resumes_import_post: {
            /**
             * Create Draft
             * @default true
             */
            create_draft: boolean;
            /**
             * File
             * Format: binary
             */
            file: string;
            /** Title */
            title?: string | null;
            /**
             * Use Llm
             * @default true
             */
            use_llm: boolean;
        };
        /**
         * BulletCriterionScore
         * @description One part of the score, with advice.
         */
        BulletCriterionScore: {
            /**
             * Key
             * @enum {string}
             */
            key: "action_verb" | "result" | "relevance" | "length";
            /** Label */
            label: string;
            /**
             * Level
             * @enum {string}
             */
            level: "strong" | "fair" | "weak";
            /** Max Score */
            max_score: number;
            /** Message */
            message: string;
            /** Score */
            score: number;
        };
        /** BulletInput */
        BulletInput: {
            /** Id */
            id: string;
            /**
             * Text
             * @default
             */
            text: string;
        };
        /**
         * BulletItem
         * @description Single achievement or responsibility bullet with a stable identifier.
         */
        BulletItem: {
            /** Confidence */
            confidence?: number | null;
            /** Factids */
            factIds?: string[];
            /** Id */
            id?: string;
            /**
             * Text
             * @default
             */
            text: string;
        };
        /**
         * BulletRewriteSchema
         * @description A suggested rewrite. Only a ``passed`` one may be applied.
         */
        BulletRewriteSchema: {
            /** Flags */
            flags: components["schemas"]["TruthFlagSchema"][];
            /** Rationale */
            rationale: string;
            /**
             * Status
             * @enum {string}
             */
            status: "passed" | "blocked" | "unverified";
            strength: components["schemas"]["BulletStrength"];
            /** Text */
            text: string;
        };
        /**
         * BulletStrength
         * @description How strong a bullet is, from 0 to 100.
         */
        BulletStrength: {
            /** Criteria */
            criteria: components["schemas"]["BulletCriterionScore"][];
            /**
             * Level
             * @enum {string}
             */
            level: "strong" | "fair" | "weak";
            /**
             * Matched Terms
             * @description Terms of the job that the bullet mentions.
             */
            matched_terms?: string[];
            /** Score */
            score: number;
        };
        /**
         * CertificateItem
         * @description JSON Resume-compatible certification entry.
         */
        CertificateItem: {
            /** Date */
            date?: string | null;
            /** Id */
            id?: string;
            /** Issuer */
            issuer?: string | null;
            /**
             * Name
             * @default
             */
            name: string;
            /** Url */
            url?: string | null;
        };
        /** ChangeRoleRequest */
        ChangeRoleRequest: {
            /**
             * Role
             * @enum {string}
             */
            role: "user" | "admin";
        };
        /**
         * CompareResponse
         * @description The differences between two saved versions, from base to target.
         */
        CompareResponse: {
            base: components["schemas"]["VersionRef"];
            /** Change Count */
            change_count: number;
            /** @description The master of the target, or null when the target is a master itself. */
            master: components["schemas"]["VersionRef"] | null;
            /** Sections */
            sections: components["schemas"]["DiffSection"][];
            target: components["schemas"]["VersionRef"];
        };
        /**
         * ConfirmUploadRequest
         * @description Request to verify and record an uploaded file.
         */
        ConfirmUploadRequest: {
            /** Content Type */
            content_type: string;
            /** Object Key */
            object_key: string;
            /** Original Filename */
            original_filename: string;
        };
        /** ContactRequest */
        ContactRequest: {
            /** Email */
            email?: string | null;
            /** Name */
            name: string;
            /** Phone */
            phone?: string | null;
            /** Role */
            role?: string | null;
            /** Url */
            url?: string | null;
        };
        /** ContactResponse */
        ContactResponse: {
            /** Email */
            email: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Phone */
            phone: string | null;
            /** Role */
            role: string | null;
            /** Url */
            url: string | null;
        };
        /** CreateAbuseFlagRequest */
        CreateAbuseFlagRequest: {
            /** Detail */
            detail: string;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** CreateApplicationRequest */
        CreateApplicationRequest: {
            /**
             * Job Posting Id
             * Format: uuid
             */
            job_posting_id: string;
            /**
             * Status
             * @default saved
             * @enum {string}
             */
            status: "saved" | "applied" | "interview" | "offer" | "rejected";
        };
        /**
         * CreateExportRequest
         * @description Request to export the saved version of a resume.
         */
        CreateExportRequest: {
            /**
             * Format
             * @enum {string}
             */
            format: "pdf" | "docx" | "thumbnail";
        };
        /** CreateExtensionCodeRequest */
        CreateExtensionCodeRequest: {
            /** Code Challenge */
            code_challenge: string;
        };
        /**
         * CreateFactRequest
         * @description A fact, with the question and requirement it answers when it came from Gap Coach.
         */
        CreateFactRequest: {
            /** Job Posting Id */
            job_posting_id?: string | null;
            /** Question */
            question?: string | null;
            /** Requirement */
            requirement?: string | null;
            /** Text */
            text: string;
        };
        /**
         * CreateJobPostingRequest
         * @description Create a job posting from pasted text or a server-fetched URL.
         */
        CreateJobPostingRequest: {
            /** Company */
            company?: string | null;
            /** Description */
            description?: string | null;
            /** Location */
            location?: string | null;
            /** Title */
            title?: string | null;
            /** Url */
            url?: string | null;
            /**
             * Use Llm
             * @default true
             */
            use_llm: boolean;
        };
        /**
         * CreateResumeRequest
         * @description Payload to create a new structured resume (or start blank).
         */
        CreateResumeRequest: {
            /** Change Summary */
            change_summary?: string | null;
            /** Confidence */
            confidence?: {
                [key: string]: number;
            } | null;
            content?: components["schemas"]["ResumeDocument"] | null;
            /** Source Text */
            source_text?: string | null;
            /** Source Type */
            source_type?: ("pdf_text" | "pdf_scanned" | "docx" | "text" | "linkedin_zip" | "blank") | null;
            /**
             * Start Blank
             * @default false
             */
            start_blank: boolean;
            /** Template Id */
            template_id?: string | null;
            /** Title */
            title: string;
        };
        /**
         * CreateShareLinkRequest
         * @description Options for a new link. By default it never expires, is open, and is not indexed.
         */
        CreateShareLinkRequest: {
            /**
             * Allow Indexing
             * @default false
             */
            allow_indexing: boolean;
            /** Expires At */
            expires_at?: string | null;
            /** Password */
            password?: string | null;
        };
        /**
         * CreateTailorJobRequest
         * @description Request to queue a Quick Tailor job for an uploaded resume.
         */
        CreateTailorJobRequest: {
            /**
             * File Id
             * Format: uuid
             */
            file_id: string;
            /** Job Description */
            job_description: string;
            /**
             * Language
             * @description Keeps the language of the resume by default.
             * @default auto
             * @enum {string}
             */
            language: "auto" | "en" | "de" | "es" | "fr" | "it" | "nl" | "pt";
        };
        /** CreateTailorRunRequest */
        CreateTailorRunRequest: {
            /**
             * Job Posting Id
             * Format: uuid
             */
            job_posting_id: string;
            /**
             * Language
             * @description Keeps the language of the resume by default.
             * @default auto
             * @enum {string}
             */
            language: "auto" | "en" | "de" | "es" | "fr" | "it" | "nl" | "pt";
            /**
             * Length
             * @default same
             * @enum {string}
             */
            length: "shorter" | "same" | "longer";
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /**
             * Tone
             * @default balanced
             * @enum {string}
             */
            tone: "concise" | "balanced" | "confident";
        };
        /** DeleteAccountRequest */
        DeleteAccountRequest: {
            /** Confirmation */
            confirmation: string;
        };
        /**
         * DiffEntry
         * @description One entry of a section, such as a job.
         */
        DiffEntry: {
            /** Lines */
            lines: components["schemas"]["DiffLine"][];
            /**
             * Reordered
             * @description Whether bullets that both sides have changed places.
             */
            reordered: boolean;
            /**
             * Status
             * @enum {string}
             */
            status: "added" | "removed" | "changed" | "unchanged";
            /** Title */
            title: string;
        };
        /**
         * DiffLine
         * @description One field or bullet, without formatting.
         */
        DiffLine: {
            /** After */
            after: string | null;
            /** Before */
            before: string | null;
            /** Bullet Id */
            bullet_id?: string | null;
            /**
             * Label
             * @default
             */
            label: string;
            promotion?: components["schemas"]["Promotion"] | null;
            /** Segments */
            segments: components["schemas"]["DiffSegment"][];
            /**
             * Status
             * @enum {string}
             */
            status: "added" | "removed" | "changed" | "unchanged";
        };
        /**
         * DiffSection
         * @description A section of the resume with every entry of either side.
         */
        DiffSection: {
            /** Change Count */
            change_count: number;
            /** Entries */
            entries: components["schemas"]["DiffEntry"][];
            /** Key */
            key: string;
            /**
             * Reordered
             * @description Whether entries that both sides have changed places.
             */
            reordered: boolean;
            /** Title */
            title: string;
        };
        /**
         * DiffSegment
         * @description A piece of text that both sides share, or that only one of them has.
         */
        DiffSegment: {
            /**
             * Op
             * @enum {string}
             */
            op: "equal" | "insert" | "delete";
            /** Text */
            text: string;
        };
        /**
         * DraftAnswerResponse
         * @description The question as it is now, and the new draft. Only a ``passed`` draft was saved.
         */
        DraftAnswerResponse: {
            draft: components["schemas"]["StarAnswer"];
            /** Flags */
            flags: components["schemas"]["TruthFlagSchema"][];
            privacy: components["schemas"]["PrivacyReport"];
            question: components["schemas"]["InterviewQuestionResponse"];
            /**
             * Status
             * @enum {string}
             */
            status: "passed" | "blocked" | "unverified" | "empty";
        };
        /**
         * EducationItem
         * @description JSON Resume-compatible education entry.
         */
        EducationItem: {
            /** Area */
            area?: string | null;
            /** Courses */
            courses?: string[];
            /** Enddate */
            endDate?: string | null;
            /** Id */
            id?: string;
            /**
             * Institution
             * @default
             */
            institution: string;
            /** Score */
            score?: string | null;
            /** Startdate */
            startDate?: string | null;
            /** Studytype */
            studyType?: string | null;
            /** Url */
            url?: string | null;
        };
        /** ExchangeExtensionCodeRequest */
        ExchangeExtensionCodeRequest: {
            /** Code */
            code: string;
            /** Code Verifier */
            code_verifier: string;
        };
        /** ExportJobResponse */
        ExportJobResponse: {
            /**
             * Job Id
             * Format: uuid
             */
            job_id: string;
            /** Status */
            status: string;
        };
        /** ExtensionCodeResponse */
        ExtensionCodeResponse: {
            /** Code */
            code: string;
        };
        /**
         * ExtensionConnection
         * @description A connected browser, as shown to its owner.
         */
        ExtensionConnection: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
        };
        /** ExtensionTokenResponse */
        ExtensionTokenResponse: {
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /** Token */
            token: string;
        };
        /**
         * FactBulletSchema
         * @description A suggested bullet. Only a ``passed`` one may be added to a resume.
         */
        FactBulletSchema: {
            /**
             * Fact Ids
             * @description The facts it was checked against. Store them as factIds of the bullet.
             */
            fact_ids: string[];
            /** Flags */
            flags: components["schemas"]["TruthFlagSchema"][];
            /** Rationale */
            rationale: string;
            /**
             * Status
             * @enum {string}
             */
            status: "passed" | "blocked" | "unverified";
            strength: components["schemas"]["BulletStrength"];
            /** Text */
            text: string;
        };
        /**
         * FactBulletsRequest
         * @description The facts to write bullets from, and the requirement they should meet.
         */
        FactBulletsRequest: {
            /** Fact Ids */
            fact_ids: string[];
            /** Job Posting Id */
            job_posting_id?: string | null;
            /** Requirement Id */
            requirement_id?: string | null;
        };
        /** FactBulletsResponse */
        FactBulletsResponse: {
            /** Bullets */
            bullets: components["schemas"]["FactBulletSchema"][];
            privacy: components["schemas"]["PrivacyReport"];
        };
        /** FactResponse */
        FactResponse: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Job Posting Id */
            job_posting_id: string | null;
            /** Question */
            question: string | null;
            /** Requirement */
            requirement: string | null;
            /** Text */
            text: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * FeatureFlagStatus
         * @description Evaluated feature flag state.
         */
        FeatureFlagStatus: {
            /** Enabled */
            enabled: boolean;
            /** Key */
            key: string;
        };
        /** FeedbackPage */
        FeedbackPage: {
            /** Items */
            items: components["schemas"]["AdminFeedback"][];
            /** Total */
            total: number;
        };
        /** FeedbackReceipt */
        FeedbackReceipt: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
        };
        /**
         * FetchJobUrlRequest
         * @description Request to fetch and clean a job posting URL server-side without saving yet.
         */
        FetchJobUrlRequest: {
            /** Url */
            url: string;
        };
        /**
         * FetchJobUrlResponse
         * @description Cleaned job text and inferred metadata extracted from a public job URL.
         */
        FetchJobUrlResponse: {
            /** Company */
            company?: string | null;
            /** Description */
            description: string;
            /** Final Url */
            final_url: string;
            /** Location */
            location?: string | null;
            /** Title */
            title?: string | null;
            /** Url */
            url: string;
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /**
         * HealthStatus
         * @description Response payload for the API liveness endpoint.
         */
        HealthStatus: {
            /** Environment */
            environment: string;
            /** Status */
            status: string;
        };
        /**
         * ImportTextRequest
         * @description JSON request body for importing pasted resume text.
         */
        ImportTextRequest: {
            /**
             * Create Draft
             * @default true
             */
            create_draft: boolean;
            /** Text */
            text: string;
            /** Title */
            title?: string | null;
            /**
             * Use Llm
             * @default true
             */
            use_llm: boolean;
        };
        /** InterviewPrepResponse */
        InterviewPrepResponse: {
            /** Job Company */
            job_company: string | null;
            /**
             * Job Posting Id
             * Format: uuid
             */
            job_posting_id: string;
            /** Job Title */
            job_title: string;
            /** Questions */
            questions: components["schemas"]["InterviewQuestionResponse"][];
            /** Requirements Without Questions */
            requirements_without_questions: number;
        };
        /** InterviewQuestionResponse */
        InterviewQuestionResponse: {
            answer: components["schemas"]["StarAnswer"] | null;
            /**
             * Answer Outdated
             * @description A fact behind the answer was edited or deleted since.
             */
            answer_outdated: boolean;
            /** Fact Ids */
            fact_ids: string[];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Practice Count */
            practice_count: number;
            /** Practiced At */
            practiced_at: string | null;
            /** Question */
            question: string;
            /** Rating */
            rating: ("again" | "almost" | "got_it") | null;
            /** Requirement */
            requirement: string;
        };
        /** JobLettersResponse */
        JobLettersResponse: {
            /** Job Company */
            job_company: string | null;
            /**
             * Job Posting Id
             * Format: uuid
             */
            job_posting_id: string;
            /** Job Title */
            job_title: string;
            /** Letters */
            letters: components["schemas"]["LetterResponse"][];
            /**
             * Resumes
             * @description Tailored for this job first.
             */
            resumes: components["schemas"]["LetterResume"][];
            /** Subject Limit */
            subject_limit: number;
        };
        /**
         * JobPostingResponse
         * @description Full saved job posting with extracted requirements.
         */
        JobPostingResponse: {
            /** Company */
            company?: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Description */
            description: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Location */
            location?: string | null;
            privacy?: components["schemas"]["PrivacyReport"] | null;
            /** Requirements */
            requirements: components["schemas"]["JobRequirementItem"][];
            /** Source Type */
            source_type: string;
            /** Source Url */
            source_url?: string | null;
            /** Title */
            title: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * JobPostingSummaryResponse
         * @description Compact job library card representation.
         */
        JobPostingSummaryResponse: {
            /** Company */
            company?: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Location */
            location?: string | null;
            /** Must Have Count */
            must_have_count: number;
            /** Nice To Have Count */
            nice_to_have_count: number;
            /** Source Type */
            source_type: string;
            /** Source Url */
            source_url?: string | null;
            /** Title */
            title: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * JobRequirementItem
         * @description Single extracted must-have or nice-to-have requirement from a job description.
         */
        JobRequirementItem: {
            /** Id */
            id: string;
            /** Keywords */
            keywords?: string[];
            /**
             * Priority
             * @default must_have
             * @enum {string}
             */
            priority: "must_have" | "nice_to_have";
            /** Text */
            text: string;
        };
        /**
         * LanguageItem
         * @description JSON Resume-compatible spoken language entry.
         */
        LanguageItem: {
            /** Fluency */
            fluency?: string | null;
            /** Id */
            id?: string;
            /**
             * Language
             * @default
             */
            language: string;
        };
        /** LetterExportRequest */
        LetterExportRequest: {
            /**
             * Format
             * @enum {string}
             */
            format: "pdf" | "docx";
        };
        /**
         * LetterResponse
         * @description A letter may only be exported or copied while its status is ``passed``.
         */
        LetterResponse: {
            /** Body */
            body: string;
            /** Character Limit */
            character_limit: number | null;
            /** Flags */
            flags: components["schemas"]["TruthFlagSchema"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "cover_letter" | "linkedin" | "email";
            /**
             * Language
             * @enum {string}
             */
            language: "en" | "de" | "es" | "fr" | "it" | "nl" | "pt";
            /**
             * Length
             * @enum {string}
             */
            length: "short" | "medium" | "long";
            /**
             * Resume Id
             * @description Empty once the resume is deleted.
             */
            resume_id: string | null;
            /**
             * Status
             * @description Unverified until checked, and again after a change of text or resume.
             * @enum {string}
             */
            status: "passed" | "blocked" | "unverified";
            /** Subject */
            subject: string;
            /**
             * Tone
             * @enum {string}
             */
            tone: "professional" | "friendly" | "confident";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** LetterResume */
        LetterResume: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Tailored
             * @description Saved from a tailor run for this job.
             */
            tailored: boolean;
            /** Title */
            title: string;
        };
        /**
         * LocationInfo
         * @description JSON Resume-compatible postal/location object.
         */
        LocationInfo: {
            /** Address */
            address?: string | null;
            /** City */
            city?: string | null;
            /** Countrycode */
            countryCode?: string | null;
            /** Postalcode */
            postalCode?: string | null;
            /** Region */
            region?: string | null;
        };
        /** MarkNotificationRequest */
        MarkNotificationRequest: {
            /** Read */
            read: boolean;
        };
        /**
         * MatchAnalysisResponse
         * @description Full Match Radar score card, explanation, and grouped requirement evaluations.
         */
        MatchAnalysisResponse: {
            counts: components["schemas"]["MatchCountsSummary"];
            /** Explanation */
            explanation: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Job Company */
            job_company?: string | null;
            /**
             * Job Posting Id
             * Format: uuid
             */
            job_posting_id: string;
            /** Job Title */
            job_title: string;
            privacy?: components["schemas"]["PrivacyReport"] | null;
            /** Requirements */
            requirements: components["schemas"]["RequirementMatchResult"][];
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Resume Version */
            resume_version: number;
            /** Score */
            score: number;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Used Llm
             * @default false
             */
            used_llm: boolean;
        };
        /**
         * MatchCountsSummary
         * @description Grouped requirement status counts.
         */
        MatchCountsSummary: {
            /**
             * Must Have Met
             * @default 0
             */
            must_have_met: number;
            /**
             * Must Have Missing
             * @default 0
             */
            must_have_missing: number;
            /**
             * Must Have Partial
             * @default 0
             */
            must_have_partial: number;
            /**
             * Nice To Have Met
             * @default 0
             */
            nice_to_have_met: number;
            /**
             * Nice To Have Missing
             * @default 0
             */
            nice_to_have_missing: number;
            /**
             * Nice To Have Partial
             * @default 0
             */
            nice_to_have_partial: number;
        };
        /**
         * MatchEvidenceItem
         * @description Verifiable resume line/bullet snippet supporting a requirement status.
         */
        MatchEvidenceItem: {
            /** Chunk Id */
            chunk_id: string;
            /** Field Path */
            field_path: string;
            /** Label */
            label: string;
            /** Section */
            section: string;
            /** Similarity */
            similarity: number;
            /** Snippet */
            snippet: string;
        };
        /** NoteRequest */
        NoteRequest: {
            /** Body */
            body: string;
        };
        /** NoteResponse */
        NoteResponse: {
            /** Body */
            body: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** NotificationList */
        NotificationList: {
            /**
             * Items
             * @description The newest, up to 50.
             */
            items: components["schemas"]["NotificationResponse"][];
            /** Unread Count */
            unread_count: number;
        };
        /** NotificationResponse */
        NotificationResponse: {
            /** Application Id */
            application_id: string | null;
            /** Body */
            body: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Read */
            read: boolean;
            /** Title */
            title: string;
            /**
             * Type
             * @constant
             */
            type: "follow_up_reminder";
        };
        /** OnboardingResponse */
        OnboardingResponse: {
            /** Dismissed Tips */
            dismissed_tips: string[];
            /**
             * Tour Status
             * @enum {string}
             */
            tour_status: "not_started" | "in_progress" | "paused" | "completed" | "skipped";
            /** Tour Step */
            tour_step: number;
        };
        /** PreferencesResponse */
        PreferencesResponse: {
            /** Follow Up Email */
            follow_up_email: boolean;
            /** Follow Up In App */
            follow_up_in_app: boolean;
            /**
             * Time Zone
             * @description IANA name. UTC is used while it is empty.
             */
            time_zone: string | null;
        };
        /**
         * PresignUploadRequest
         * @description Request to generate a signed S3/R2 PUT URL for a resume upload.
         */
        PresignUploadRequest: {
            /** Content Type */
            content_type: string;
            /** Filename */
            filename: string;
            /** Size Bytes */
            size_bytes: number;
        };
        /**
         * PresignUploadResponse
         * @description Signed upload URL and generated per-user object key.
         */
        PresignUploadResponse: {
            /** Expires In */
            expires_in: number;
            /** Object Key */
            object_key: string;
            /**
             * Upload Id
             * Format: uuid
             */
            upload_id: string;
            /** Upload Url */
            upload_url: string;
        };
        /**
         * PreviewRequest
         * @description Unsaved resume content to render in one or more templates.
         */
        PreviewRequest: {
            content: components["schemas"]["ResumeDocument"];
            /** Template Slugs */
            template_slugs: string[];
        };
        /**
         * PreviewResponse
         * @description Rendered pages by template slug, with the page geometry needed to spot overflow.
         */
        PreviewResponse: {
            /** Margin Mm */
            margin_mm: number;
            /** Page Height Mm */
            page_height_mm: number;
            /** Page Width Mm */
            page_width_mm: number;
            /** Pages */
            pages: {
                [key: string]: string;
            };
        };
        /**
         * PrivacyReport
         * @description What was hidden from the AI provider, and the text that it received instead.
         */
        PrivacyReport: {
            /** Model */
            model: string;
            /** Provider */
            provider: string;
            /** Redactions */
            redactions: {
                [key: string]: number;
            };
            /** Sent Text */
            sent_text: string;
        };
        /**
         * ProjectItem
         * @description JSON Resume-compatible project entry with stable bullet IDs.
         */
        ProjectItem: {
            /** Description */
            description?: string | null;
            /** Enddate */
            endDate?: string | null;
            /** Highlights */
            highlights?: components["schemas"]["BulletItem"][];
            /** Id */
            id?: string;
            /** Keywords */
            keywords?: string[];
            /**
             * Name
             * @default
             */
            name: string;
            /** Startdate */
            startDate?: string | null;
            /** Url */
            url?: string | null;
        };
        /**
         * PromoteBulletRequest
         * @description Copies one bullet of a tailored resume to its master.
         */
        PromoteBulletRequest: {
            /** Bullet Id */
            bullet_id: string;
            /**
             * Master Version
             * @description The master version the user saw. A newer one is not overwritten.
             */
            master_version: number;
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Version */
            version: number;
        };
        /**
         * PromoteBulletResponse
         * @description The new version of the master resume.
         */
        PromoteBulletResponse: {
            master: components["schemas"]["VersionRef"];
        };
        /**
         * Promotion
         * @description What promoting a bullet to the master resume would do.
         */
        Promotion: {
            /**
             * Master Text
             * @description The text in the master resume that would be replaced.
             */
            master_text?: string | null;
            /**
             * State
             * @enum {string}
             */
            state: "replace" | "add" | "same" | "no_entry";
        };
        /** ProposalDecisionRequest */
        ProposalDecisionRequest: {
            /**
             * Action
             * @enum {string}
             */
            action: "accept" | "reject" | "edit" | "confirm_flags" | "accept_all" | "reject_all" | "undo";
            /** Edited Text */
            edited_text?: string | null;
            /** Revision */
            revision: number;
            /** Target Id */
            target_id?: string | null;
        };
        /** ProviderStatus */
        ProviderStatus: {
            /** Calls */
            calls: number;
            /** Failed Calls */
            failed_calls: number;
            /**
             * Failures
             * @description Failed calls by reason.
             */
            failures: {
                [key: string]: number;
            };
            /**
             * Health
             * @enum {string}
             */
            health: "healthy" | "degraded" | "down" | "idle" | "off";
            /** Last Failure At */
            last_failure_at: string | null;
            /** Last Success At */
            last_success_at: string | null;
            /** Latency P50 Ms */
            latency_p50_ms: number | null;
            /** Latency P95 Ms */
            latency_p95_ms: number | null;
            /** Models */
            models: string[];
            /** Provider */
            provider: string;
        };
        /** ProvidersResponse */
        ProvidersResponse: {
            /**
             * Providers
             * @description In the order they are tried.
             */
            providers: components["schemas"]["ProviderStatus"][];
            /** Window Hours */
            window_hours: number;
        };
        /** PublishAnnouncementRequest */
        PublishAnnouncementRequest: {
            /** Ends At */
            ends_at?: string | null;
            /** Message */
            message: string;
            /**
             * Tone
             * @default info
             * @enum {string}
             */
            tone: "info" | "warning";
        };
        /** QueueCount */
        QueueCount: {
            /** Count */
            count: number;
            /** Job Type */
            job_type: string;
            /** Status */
            status: string;
        };
        /** QueueJob */
        QueueJob: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Error Message */
            error_message: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Job Type */
            job_type: string;
            /** Status */
            status: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * User Id
             * Format: uuid
             */
            user_id: string;
        };
        /** QueueResponse */
        QueueResponse: {
            /** Counts */
            counts: components["schemas"]["QueueCount"][];
            /** Items */
            items: components["schemas"]["QueueJob"][];
            /** Oldest Waiting At */
            oldest_waiting_at: string | null;
            /** Total */
            total: number;
        };
        /** RateQuestionRequest */
        RateQuestionRequest: {
            /**
             * Rating
             * @enum {string}
             */
            rating: "again" | "almost" | "got_it";
        };
        /**
         * ReadinessChecks
         * @description Dependency check statuses for /readyz.
         */
        ReadinessChecks: {
            /**
             * Database
             * @enum {string}
             */
            database: "ok" | "error";
            /**
             * R2
             * @enum {string}
             */
            r2: "ok" | "skipped" | "error";
            /**
             * Valkey
             * @enum {string}
             */
            valkey: "ok" | "error";
        };
        /**
         * ReadinessStatus
         * @description Response payload for the API readiness endpoint.
         */
        ReadinessStatus: {
            checks: components["schemas"]["ReadinessChecks"];
            /**
             * Status
             * @enum {string}
             */
            status: "ready" | "not_ready";
        };
        /**
         * RenameResumeRequest
         * @description Payload to rename a resume from the library.
         */
        RenameResumeRequest: {
            /** Title */
            title: string;
        };
        /**
         * RequirementMatchResult
         * @description Evaluation of a single requirement with status chip, reason, and evidence snippets.
         */
        RequirementMatchResult: {
            /**
             * Best Similarity
             * @default 0
             */
            best_similarity: number;
            /** Evidence */
            evidence?: components["schemas"]["MatchEvidenceItem"][];
            /**
             * Priority
             * @enum {string}
             */
            priority: "must_have" | "nice_to_have";
            /** Reason */
            reason: string;
            /** Requirement Id */
            requirement_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "met" | "partial" | "missing";
            /** Text */
            text: string;
        };
        /**
         * ResumeConflictResponse
         * @description Payload returned with HTTP 409 when saving a stale resume version.
         */
        ResumeConflictResponse: {
            current_resume: components["schemas"]["ResumeResponse"];
            /** Current Version */
            current_version: number;
            /** Detail */
            detail: string;
            /** Expected Version */
            expected_version: number;
        };
        /**
         * ResumeDocument
         * @description Top-level JSON Resume-compatible structured resume document.
         */
        ResumeDocument: {
            basics?: components["schemas"]["BasicsSection"];
            /** Certificates */
            certificates?: components["schemas"]["CertificateItem"][];
            /** Education */
            education?: components["schemas"]["EducationItem"][];
            /** Languages */
            languages?: components["schemas"]["LanguageItem"][];
            meta?: components["schemas"]["ResumeMeta"];
            /** Projects */
            projects?: components["schemas"]["ProjectItem"][];
            /** Skills */
            skills?: components["schemas"]["SkillItem"][];
            /** Volunteer */
            volunteer?: components["schemas"]["VolunteerItem"][];
            /** Work */
            work?: components["schemas"]["WorkItem"][];
        };
        /**
         * ResumeExportResponse
         * @description Status of an export and, once finished, its download link.
         */
        ResumeExportResponse: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Download Url */
            download_url: string | null;
            /** Error Message */
            error_message: string | null;
            /** Filename */
            filename: string;
            /** Format */
            format: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Page Count */
            page_count: number | null;
            /** Status */
            status: string;
        };
        /**
         * ResumeImportResponse
         * @description Structured parse output returned by the multi-format import pipeline.
         */
        ResumeImportResponse: {
            /** Confidence */
            confidence: {
                [key: string]: number;
            };
            content: components["schemas"]["ResumeDocument"];
            /** Low Confidence Fields */
            low_confidence_fields: string[];
            privacy?: components["schemas"]["PrivacyReport"] | null;
            resume?: components["schemas"]["ResumeResponse"] | null;
            /** Source Text */
            source_text: string;
            /**
             * Source Type
             * @enum {string}
             */
            source_type: "pdf_text" | "pdf_scanned" | "docx" | "text" | "linkedin_zip" | "blank";
            /** Suggested Title */
            suggested_title: string;
            /**
             * Used Llm
             * @default false
             */
            used_llm: boolean;
            /** Warnings */
            warnings?: string[];
        };
        /**
         * ResumeMeta
         * @description Schema & rendering metadata stored alongside resume content.
         */
        ResumeMeta: {
            /** Hiddensections */
            hiddenSections?: string[];
            /**
             * Locale
             * @default en
             */
            locale: string;
            /**
             * Schemaversion
             * @default 1.0.0
             */
            schemaVersion: string;
            /** Sectionorder */
            sectionOrder?: string[];
            style?: components["schemas"]["ResumeStyle"];
        };
        /**
         * ResumeResponse
         * @description Full resume document including source text and confidence map.
         */
        ResumeResponse: {
            /** Confidence */
            confidence: {
                [key: string]: number;
            } | null;
            content: components["schemas"]["ResumeDocument"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Archived */
            is_archived: boolean;
            /** Source Text */
            source_text: string | null;
            /** Source Type */
            source_type: string | null;
            /** Template Id */
            template_id: string | null;
            /** Title */
            title: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /** Version */
            version: number;
        };
        /**
         * ResumeStyle
         * @description Design choices. Accent colour and fonts fall back to the template's own when unset.
         */
        ResumeStyle: {
            /** Accentcolor */
            accentColor?: string | null;
            /**
             * Density
             * @default comfortable
             * @enum {string}
             */
            density: "compact" | "comfortable" | "spacious";
            /** Fontpair */
            fontPair?: ("inter" | "source-sans" | "source-serif" | "lora-source-sans") | null;
            /**
             * Pagesize
             * @default A4
             * @enum {string}
             */
            pageSize: "A4" | "Letter";
        };
        /**
         * ResumeSummaryResponse
         * @description Compact resume row returned by list endpoint.
         */
        ResumeSummaryResponse: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Archived */
            is_archived: boolean;
            /** Preview Html */
            preview_html?: string | null;
            /** Source Type */
            source_type: string | null;
            /** Template Id */
            template_id: string | null;
            /** Title */
            title: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /** Version */
            version: number;
        };
        /**
         * ResumeVersionResponse
         * @description Full immutable snapshot of a saved resume version.
         */
        ResumeVersionResponse: {
            /** Change Summary */
            change_summary: string | null;
            content: components["schemas"]["ResumeDocument"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Title */
            title: string;
            /** Version */
            version: number;
        };
        /**
         * ResumeVersionSummaryResponse
         * @description Metadata for an immutable resume snapshot.
         */
        ResumeVersionSummaryResponse: {
            /** Change Summary */
            change_summary: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Title */
            title: string;
            /** Version */
            version: number;
        };
        /** RetrySemanticCheckRequest */
        RetrySemanticCheckRequest: {
            /** Revision */
            revision: number;
            /** Target Id */
            target_id: string;
        };
        /**
         * RewriteBulletRequest
         * @description The resume as it is in the editor, and the bullet to rewrite.
         */
        RewriteBulletRequest: {
            /** Bullet Id */
            bullet_id: string;
            content: components["schemas"]["ResumeDocument"];
            /** Job Posting Id */
            job_posting_id?: string | null;
        };
        /** RewriteBulletResponse */
        RewriteBulletResponse: {
            original_strength: components["schemas"]["BulletStrength"];
            /** Original Text */
            original_text: string;
            privacy: components["schemas"]["PrivacyReport"];
            /** Rewrites */
            rewrites: components["schemas"]["BulletRewriteSchema"][];
        };
        /**
         * RunMatchRadarRequest
         * @description Run Match Radar for a saved job against a target resume.
         */
        RunMatchRadarRequest: {
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /**
             * Use Llm
             * @default true
             */
            use_llm: boolean;
        };
        /** SaveFeatureFlagRequest */
        SaveFeatureFlagRequest: {
            /** Description */
            description?: string | null;
            /** Enabled */
            enabled: boolean;
            /** Rollout Percentage */
            rollout_percentage: number;
        };
        /** SaveTailorRunRequest */
        SaveTailorRunRequest: {
            /** Revision */
            revision: number;
            /** Title */
            title?: string | null;
        };
        /** SaveTailorRunResponse */
        SaveTailorRunResponse: {
            /**
             * Already Saved
             * @default false
             */
            already_saved: boolean;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /**
             * Saved Resume Id
             * Format: uuid
             */
            saved_resume_id: string;
            /** Title */
            title: string;
            /** Version */
            version: number;
        };
        /**
         * ScoreBulletsRequest
         * @description Bullets as they are in the editor, saved or not.
         */
        ScoreBulletsRequest: {
            /** Bullets */
            bullets: components["schemas"]["BulletInput"][];
            /** Job Posting Id */
            job_posting_id?: string | null;
        };
        /**
         * ScoreBulletsResponse
         * @description Scores by bullet ID. Empty bullets have none.
         */
        ScoreBulletsResponse: {
            /** Scores */
            scores: {
                [key: string]: components["schemas"]["BulletStrength"];
            };
        };
        /** SendFeedbackRequest */
        SendFeedbackRequest: {
            /**
             * Category
             * @enum {string}
             */
            category: "bug" | "idea" | "question" | "other";
            /** Message */
            message: string;
            /** Page */
            page?: string | null;
        };
        /** SessionSummary */
        SessionSummary: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Ip Address */
            ip_address: string | null;
            /** User Agent */
            user_agent: string | null;
        };
        /**
         * ShareLinkResponse
         * @description A link as its owner sees it.
         */
        ShareLinkResponse: {
            /** Allow Indexing */
            allow_indexing: boolean;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Expires At */
            expires_at: string | null;
            /** Has Password */
            has_password: boolean;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Expired */
            is_expired: boolean;
            /** Last Viewed At */
            last_viewed_at: string | null;
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Slug */
            slug: string;
            /** View Count */
            view_count: number;
        };
        /**
         * SharedPdfPending
         * @description The PDF is being made. Ask again after the Retry-After header.
         */
        SharedPdfPending: {
            /** Detail */
            detail: string;
        };
        /**
         * SharedResume
         * @description The public page. It leaves out the title, which is a private note of the owner.
         */
        SharedResume: {
            /** Allow Indexing */
            allow_indexing: boolean;
            /**
             * Css
             * @description Styles that only apply inside the 'shared-resume' class.
             */
            css: string;
            /** Headline */
            headline: string;
            /**
             * Html
             * @description The resume as an HTML fragment, without user-written markup.
             */
            html: string;
            /** Locale */
            locale: string;
            /** Name */
            name: string;
        };
        /**
         * SharedResumeResponse
         * @description The resume, or only the fact that a password is needed.
         */
        SharedResumeResponse: {
            /** Locked */
            locked: boolean;
            resume?: components["schemas"]["SharedResume"] | null;
        };
        /**
         * SkillItem
         * @description JSON Resume-compatible skill group entry.
         */
        SkillItem: {
            /** Id */
            id?: string;
            /** Keywords */
            keywords?: string[];
            /** Level */
            level?: string | null;
            /**
             * Name
             * @default
             */
            name: string;
        };
        /**
         * SocialProfile
         * @description JSON Resume-compatible social/portfolio profile link.
         */
        SocialProfile: {
            /**
             * Network
             * @default
             */
            network: string;
            /** Url */
            url?: string | null;
            /** Username */
            username?: string | null;
        };
        /**
         * StarAnswer
         * @description A part is empty when none of the facts cover it.
         */
        StarAnswer: {
            /**
             * Action
             * @default
             */
            action: string;
            /**
             * Result
             * @default
             */
            result: string;
            /**
             * Situation
             * @default
             */
            situation: string;
            /**
             * Task
             * @default
             */
            task: string;
        };
        /**
         * TailorJobResponse
         * @description Status and outputs for a Quick Tailor job.
         */
        TailorJobResponse: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Error Message */
            error_message: string | null;
            /** Gaps */
            gaps: string[];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Outputs */
            outputs: components["schemas"]["TailorOutputFile"][];
            /** Progress */
            progress: number;
            /** Redactions */
            redactions: {
                [key: string]: number;
            } | null;
            /** Run After */
            run_after: string | null;
            /** Stage */
            stage: string;
            /** Status */
            status: string;
            /** Tailored Preview */
            tailored_preview: string | null;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * TailorOutputFile
         * @description Signed download link for a generated PDF or DOCX artifact.
         */
        TailorOutputFile: {
            /** Download Url */
            download_url: string;
            /** Filename */
            filename: string;
            /** Format */
            format: string;
        };
        /**
         * TailorProposalSchema
         * @description One addressable proposal inside a tailor run.
         */
        TailorProposalSchema: {
            /**
             * Decision
             * @default pending
             * @enum {string}
             */
            decision: "pending" | "accepted" | "edited" | "rejected";
            /** Edited Flags */
            edited_flags?: components["schemas"]["TruthFlagSchema"][] | null;
            /** Edited Rules Ran */
            edited_rules_ran?: boolean | null;
            /** Edited Semantic Error */
            edited_semantic_error?: string | null;
            /** Edited Semantic Status */
            edited_semantic_status?: ("passed" | "flagged" | "unverified") | null;
            /** Edited Text */
            edited_text?: string | null;
            /** Entry Id */
            entry_id?: string | null;
            /**
             * Entry Label
             * @default
             */
            entry_label: string;
            /** Flags */
            flags?: components["schemas"]["TruthFlagSchema"][];
            /** Original Text */
            original_text: string;
            /** Proposed Flags */
            proposed_flags?: components["schemas"]["TruthFlagSchema"][] | null;
            /** Proposed Rules Ran */
            proposed_rules_ran?: boolean | null;
            /** Proposed Semantic Error */
            proposed_semantic_error?: string | null;
            /** Proposed Semantic Status */
            proposed_semantic_status?: ("passed" | "flagged" | "unverified") | null;
            /** Proposed Text */
            proposed_text: string;
            /**
             * Rationale
             * @default
             */
            rationale: string;
            /**
             * Rules Ran
             * @default false
             */
            rules_ran: boolean;
            /** Section */
            section: string;
            /** Semantic Error */
            semantic_error?: string | null;
            /**
             * Semantic Status
             * @default unverified
             * @enum {string}
             */
            semantic_status: "passed" | "flagged" | "unverified";
            /** Source Ids */
            source_ids: string[];
            /** Target Id */
            target_id: string;
        };
        /**
         * TailorRunCounts
         * @description Summary counts shown beside Save and in the change summary.
         */
        TailorRunCounts: {
            /** Accepted */
            accepted: number;
            /** Edited */
            edited: number;
            /** Flagged Unconfirmed */
            flagged_unconfirmed: number;
            /** Pending */
            pending: number;
            /** Rejected */
            rejected: number;
            /** Total */
            total: number;
            /** Unverified */
            unverified: number;
        };
        /** TailorRunResponse */
        TailorRunResponse: {
            /**
             * Can Undo
             * @default false
             */
            can_undo: boolean;
            counts: components["schemas"]["TailorRunCounts"];
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Error Message */
            error_message?: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Job Posting Id
             * Format: uuid
             */
            job_posting_id: string;
            /**
             * Language
             * @enum {string}
             */
            language: "auto" | "en" | "de" | "es" | "fr" | "it" | "nl" | "pt";
            /**
             * Length
             * @enum {string}
             */
            length: "shorter" | "same" | "longer";
            /** Model */
            model?: string | null;
            /** Privacy Report */
            privacy_report?: {
                [key: string]: unknown;
            } | null;
            /** Proposals */
            proposals: components["schemas"]["TailorProposalSchema"][];
            /** Provider */
            provider?: string | null;
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Resume Snapshot */
            resume_snapshot: {
                [key: string]: unknown;
            };
            /** Revision */
            revision: number;
            /** Saved Resume Id */
            saved_resume_id?: string | null;
            /** Source Resume Version */
            source_resume_version: number;
            /**
             * Status
             * @enum {string}
             */
            status: "queued" | "processing" | "completed" | "failed";
            /**
             * Tone
             * @enum {string}
             */
            tone: "concise" | "balanced" | "confident";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * TemplateResponse
         * @description Serialized resume template metadata.
         */
        TemplateResponse: {
            /** Category */
            category: string;
            /** Description */
            description: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Default */
            is_default: boolean;
            /** Layout Config */
            layout_config: {
                [key: string]: unknown;
            };
            /** Name */
            name: string;
            /** Preview Image Url */
            preview_image_url: string | null;
            /** Slug */
            slug: string;
        };
        /**
         * TreeNode
         * @description A resume in the tree. A master resume has no parent.
         */
        TreeNode: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Parent Id
             * @description The closest resume it was tailored from that is not in the trash.
             */
            parent_id: string | null;
            /**
             * Parent Version
             * @description The version of the parent it was tailored from, when the parent is known.
             */
            parent_version: number | null;
            /**
             * Tailored For
             * @description The title of the job it was tailored for.
             */
            tailored_for: string | null;
            /** Title */
            title: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /** Version */
            version: number;
        };
        /**
         * TruthFlagSchema
         * @description One deterministic or semantic Truth Guard flag attached to a proposal.
         */
        TruthFlagSchema: {
            /**
             * Confirmed
             * @default false
             */
            confirmed: boolean;
            /**
             * Kind
             * @enum {string}
             */
            kind: "number" | "date" | "title" | "employer" | "tech" | "semantic";
            /** Reason */
            reason: string;
            /**
             * Source
             * @default rule
             * @enum {string}
             */
            source: "rule" | "semantic";
            /** Value */
            value: string;
        };
        /**
         * UnlockShareRequest
         * @description The password that a visitor typed.
         */
        UnlockShareRequest: {
            /** Password */
            password: string;
        };
        /**
         * UnlockShareResponse
         * @description Proof that the visitor knows the password, for the X-Share-Token header.
         */
        UnlockShareResponse: {
            /** Expires In */
            expires_in: number;
            /** Token */
            token: string;
        };
        /** UnsubscribeResponse */
        UnsubscribeResponse: {
            /**
             * Email Type
             * @constant
             */
            email_type: "follow_up_reminder";
        };
        /** UpdateAbuseFlagRequest */
        UpdateAbuseFlagRequest: {
            /**
             * Status
             * @enum {string}
             */
            status: "open" | "resolved" | "dismissed";
        };
        /**
         * UpdateApplicationRequest
         * @description Only the fields that are sent change. Null clears a field.
         */
        UpdateApplicationRequest: {
            /**
             * Applied At
             * @description Clearing it also clears the response date and the saved cover letter.
             */
            applied_at?: string | null;
            /**
             * Follow Up On
             * @description A day in the user's time zone.
             */
            follow_up_on?: string | null;
            /** Responded At */
            responded_at?: string | null;
            /** Resume Version Id */
            resume_version_id?: string | null;
            /**
             * Revision
             * @description The revision this change is based on.
             */
            revision: number;
            /** Salary Currency */
            salary_currency?: string | null;
            /** Salary Max */
            salary_max?: number | null;
            /** Salary Min */
            salary_min?: number | null;
            /** Salary Period */
            salary_period?: ("year" | "month" | "day" | "hour") | null;
            /** Status */
            status?: ("saved" | "applied" | "interview" | "offer" | "rejected") | null;
        };
        /** UpdateFactRequest */
        UpdateFactRequest: {
            /** Text */
            text: string;
        };
        /** UpdateFeedbackRequest */
        UpdateFeedbackRequest: {
            /**
             * Status
             * @enum {string}
             */
            status: "new" | "reviewed" | "closed";
        };
        /**
         * UpdateJobPostingRequest
         * @description Update editable job posting metadata and/or description.
         */
        UpdateJobPostingRequest: {
            /** Company */
            company?: string | null;
            /** Description */
            description?: string | null;
            /** Location */
            location?: string | null;
            /** Title */
            title?: string | null;
            /**
             * Use Llm
             * @default true
             */
            use_llm: boolean;
        };
        /** UpdateLetterRequest */
        UpdateLetterRequest: {
            /**
             * Body
             * @description One paragraph per line with inline HTML in a cover letter, else plain text.
             */
            body: string;
            /**
             * Subject
             * @default
             */
            subject: string;
        };
        /**
         * UpdateOnboardingRequest
         * @description Only the fields that are sent are changed.
         */
        UpdateOnboardingRequest: {
            /** Dismiss Tip */
            dismiss_tip?: string | null;
            /**
             * Reset Tips
             * @default false
             */
            reset_tips: boolean;
            /** Tour Status */
            tour_status?: ("not_started" | "in_progress" | "paused" | "completed" | "skipped") | null;
            /** Tour Step */
            tour_step?: number | null;
        };
        /**
         * UpdatePreferencesRequest
         * @description Only the fields that are sent change.
         */
        UpdatePreferencesRequest: {
            /** Follow Up Email */
            follow_up_email?: boolean | null;
            /** Follow Up In App */
            follow_up_in_app?: boolean | null;
            /** Time Zone */
            time_zone?: string | null;
        };
        /** UpdateProfileRequest */
        UpdateProfileRequest: {
            /** Name */
            name: string;
        };
        /**
         * UpdateResumeRequest
         * @description Payload to update a resume with optimistic concurrency version check.
         */
        UpdateResumeRequest: {
            /** Change Summary */
            change_summary?: string | null;
            /** Confidence */
            confidence?: {
                [key: string]: number;
            } | null;
            content: components["schemas"]["ResumeDocument"];
            /** Is Archived */
            is_archived?: boolean | null;
            /** Template Id */
            template_id?: string | null;
            /** Title */
            title?: string | null;
            /**
             * Version
             * @description Expected current version for optimistic locking.
             */
            version: number;
        };
        /**
         * UploadedFileSummary
         * @description Confirmed file metadata owned by the authenticated user.
         */
        UploadedFileSummary: {
            /** Content Type */
            content_type: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Expires At */
            expires_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Original Filename */
            original_filename: string;
            /** Purpose */
            purpose: string;
            /** Size Bytes */
            size_bytes: number;
        };
        /** UsageDay */
        UsageDay: {
            /** Active Users */
            active_users: number;
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Runs */
            runs: number;
        };
        /** UsageResponse */
        UsageResponse: {
            /** Ai Runs */
            ai_runs: number;
            /** Ai Users */
            ai_users: number;
            /** Daily Limit */
            daily_limit: number;
            /**
             * Days
             * @description Oldest first, with a row for each UTC day.
             */
            days: components["schemas"]["UsageDay"][];
            /** Input Tokens */
            input_tokens: number;
            /** Llm Calls */
            llm_calls: number;
            /** New Users */
            new_users: number;
            /** Output Tokens */
            output_tokens: number;
            /** Resumes */
            resumes: number;
            /** Users */
            users: number;
        };
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
        };
        /**
         * VersionRef
         * @description One side of a comparison.
         */
        VersionRef: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /** Title */
            title: string;
            /** Version */
            version: number;
        };
        /**
         * VolunteerItem
         * @description JSON Resume-compatible volunteer experience entry.
         */
        VolunteerItem: {
            /** Enddate */
            endDate?: string | null;
            /** Highlights */
            highlights?: components["schemas"]["BulletItem"][];
            /** Id */
            id?: string;
            /**
             * Organization
             * @default
             */
            organization: string;
            /**
             * Position
             * @default
             */
            position: string;
            /** Startdate */
            startDate?: string | null;
            /** Summary */
            summary?: string | null;
            /** Url */
            url?: string | null;
        };
        /** WeekStats */
        WeekStats: {
            /** Applied */
            applied: number;
            /**
             * Responded
             * @description Of those sent this week, how many got a response.
             */
            responded: number;
            /**
             * Week Start
             * Format: date
             */
            week_start: string;
        };
        /**
         * WorkItem
         * @description JSON Resume-compatible work experience entry with stable bullet IDs.
         */
        WorkItem: {
            /** Enddate */
            endDate?: string | null;
            /** Highlights */
            highlights?: components["schemas"]["BulletItem"][];
            /** Id */
            id?: string;
            /**
             * Name
             * @default
             */
            name: string;
            /**
             * Position
             * @default
             */
            position: string;
            /** Startdate */
            startDate?: string | null;
            /** Summary */
            summary?: string | null;
            /** Url */
            url?: string | null;
        };
        /**
         * WriteLetterRequest
         * @description Write a letter, replacing the saved one of the same kind.
         */
        WriteLetterRequest: {
            /**
             * Kind
             * @enum {string}
             */
            kind: "cover_letter" | "linkedin" | "email";
            /**
             * Language
             * @default en
             * @enum {string}
             */
            language: "en" | "de" | "es" | "fr" | "it" | "nl" | "pt";
            /**
             * Length
             * @description Only used for cover letters.
             * @default medium
             * @enum {string}
             */
            length: "short" | "medium" | "long";
            /**
             * Resume Id
             * Format: uuid
             */
            resume_id: string;
            /**
             * Tone
             * @default professional
             * @enum {string}
             */
            tone: "professional" | "friendly" | "confident";
        };
        /** WriteLetterResponse */
        WriteLetterResponse: {
            letter: components["schemas"]["LetterResponse"];
            privacy: components["schemas"]["PrivacyReport"];
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    healthz_healthz_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthStatus"];
                };
            };
        };
    };
    readyz_readyz_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReadinessStatus"];
                };
            };
            /** @description Dependency unreachable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReadinessStatus"];
                };
            };
        };
    };
    delete_account_v1_account_delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeleteAccountRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_export_v1_account_export_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExportJobResponse"];
                };
            };
        };
    };
    read_me_v1_account_me_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountProfile"];
                };
            };
        };
    };
    update_me_v1_account_me_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateProfileRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountProfile"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_sessions_v1_account_sessions_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionSummary"][];
                };
            };
        };
    };
    delete_session_v1_account_sessions__session_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_abuse_flags_v1_admin_abuse_flags_get: {
        parameters: {
            query?: {
                status?: ("open" | "resolved" | "dismissed") | null;
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AbuseFlagPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_abuse_flag_v1_admin_abuse_flags_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateAbuseFlagRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAbuseFlag"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_abuse_flag_v1_admin_abuse_flags__flag_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                flag_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateAbuseFlagRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAbuseFlag"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    put_announcement_v1_admin_announcement_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PublishAnnouncementRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnnouncementResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_announcement_v1_admin_announcement_delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    get_audit_events_v1_admin_audit_events_get: {
        parameters: {
            query?: {
                admin_only?: boolean;
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuditPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_feature_flags_v1_admin_feature_flags_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminFeatureFlag"][];
                };
            };
        };
    };
    put_feature_flag_v1_admin_feature_flags__key__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveFeatureFlagRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminFeatureFlag"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_feature_flag_v1_admin_feature_flags__key__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_feedback_v1_admin_feedback_get: {
        parameters: {
            query?: {
                status?: ("new" | "reviewed" | "closed") | null;
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeedbackPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_feedback_v1_admin_feedback__feedback_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                feedback_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateFeedbackRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminFeedback"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_providers_v1_admin_providers_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProvidersResponse"];
                };
            };
        };
    };
    get_queue_v1_admin_queue_get: {
        parameters: {
            query?: {
                status?: string | null;
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QueueResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_usage_v1_admin_usage_get: {
        parameters: {
            query?: {
                days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_users_v1_admin_users_get: {
        parameters: {
            query?: {
                search?: string;
                sort?: "newest" | "usage";
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminUserPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_user_v1_admin_users__user_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangeRoleRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_ai_usage_v1_ai_usage_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AiUsageResponse"];
                };
            };
        };
    };
    get_announcement_v1_announcement_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnnouncementResponse"] | null;
                };
            };
        };
    };
    get_applications_v1_applications_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApplicationSummary"][];
                };
            };
        };
    };
    post_application_v1_applications_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateApplicationRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApplicationDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    put_contact_v1_applications_contacts__contact_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                contact_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContactResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_contact_v1_applications_contacts__contact_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                contact_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    put_note_v1_applications_notes__note_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                note_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NoteRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NoteResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_note_v1_applications_notes__note_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                note_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_application_stats_v1_applications_stats_get: {
        parameters: {
            query?: {
                /** @description IANA name */
                time_zone?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApplicationStats"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_application_v1_applications__application_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                application_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApplicationDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_application_v1_applications__application_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                application_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_application_v1_applications__application_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                application_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateApplicationRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApplicationDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_contact_v1_applications__application_id__contacts_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                application_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContactResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_note_v1_applications__application_id__notes_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                application_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NoteRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NoteResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_rewrite_bullet_v1_bullets_rewrite_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RewriteBulletRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RewriteBulletResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_score_bullets_v1_bullets_score_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ScoreBulletsRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScoreBulletsResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_code_v1_extension_codes_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateExtensionCodeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtensionCodeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_connections_v1_extension_connections_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtensionConnection"][];
                };
            };
        };
    };
    delete_connection_v1_extension_connections__connection_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                connection_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_job_v1_extension_jobs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateJobPostingRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobPostingResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_token_v1_extension_token_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExchangeExtensionCodeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtensionTokenResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_token_v1_extension_token_delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    get_facts_v1_facts_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FactResponse"][];
                };
            };
        };
    };
    post_fact_v1_facts_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateFactRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FactResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_fact_bullets_v1_facts_bullets_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FactBulletsRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FactBulletsResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_fact_v1_facts__fact_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fact_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_fact_v1_facts__fact_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fact_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateFactRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FactResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_feature_flag_v1_feature_flags__flag_key__get: {
        parameters: {
            query?: {
                user_id?: string | null;
            };
            header?: never;
            path: {
                flag_key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeatureFlagStatus"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_feedback_v1_feedback_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SendFeedbackRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeedbackReceipt"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_question_v1_interview_questions__question_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                question_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_draft_v1_interview_questions__question_id__draft_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                question_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftAnswerResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_rating_v1_interview_questions__question_id__rating_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                question_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RateQuestionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewQuestionResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_jobs_v1_jobs_get: {
        parameters: {
            query?: {
                q?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobPostingSummaryResponse"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_job_v1_jobs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateJobPostingRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobPostingResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    fetch_job_from_url_v1_jobs_fetch_url_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FetchJobUrlRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FetchJobUrlResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_job_v1_jobs__job_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobPostingResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_job_v1_jobs__job_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateJobPostingRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobPostingResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_job_v1_jobs__job_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_interview_v1_jobs__job_id__interview_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewPrepResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_interview_v1_jobs__job_id__interview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewPrepResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_letters_v1_jobs__job_id__letters_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobLettersResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_letter_v1_jobs__job_id__letters_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WriteLetterRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WriteLetterResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_job_match_v1_jobs__job_id__match_get: {
        parameters: {
            query: {
                resume_id: string;
            };
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MatchAnalysisResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    match_job_to_resume_v1_jobs__job_id__match_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RunMatchRadarRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MatchAnalysisResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    put_letter_v1_letters__letter_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                letter_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateLetterRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LetterResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_letter_v1_letters__letter_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                letter_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_check_v1_letters__letter_id__check_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                letter_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LetterResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_export_v1_letters__letter_id__exports_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                letter_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LetterExportRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeExportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_export_v1_letters__letter_id__exports__export_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                letter_id: string;
                export_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeExportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_preview_v1_letters__letter_id__preview_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                letter_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PreviewResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_notifications_v1_notifications_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationList"];
                };
            };
        };
    };
    get_preferences_v1_notifications_preferences_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PreferencesResponse"];
                };
            };
        };
    };
    patch_preferences_v1_notifications_preferences_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdatePreferencesRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PreferencesResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_read_all_v1_notifications_read_all_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationList"];
                };
            };
        };
    };
    open_unsubscribe_page_v1_notifications_unsubscribe_get: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            303: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_unsubscribe_v1_notifications_unsubscribe_post: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnsubscribeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_notification_v1_notifications__notification_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                notification_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MarkNotificationRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_onboarding_v1_onboarding_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OnboardingResponse"];
                };
            };
        };
    };
    patch_onboarding_v1_onboarding_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateOnboardingRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OnboardingResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_sample_resume_v1_onboarding_sample_resume_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
        };
    };
    get_shared_resume_v1_public_shares__slug__get: {
        parameters: {
            query?: {
                count_view?: boolean;
            };
            header?: {
                "X-Share-Token"?: string | null;
            };
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SharedResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_shared_pdf_v1_public_shares__slug__pdf_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Share-Token"?: string | null;
            };
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The PDF */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": unknown;
                };
            };
            /** @description The PDF is still being made */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SharedPdfPending"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_unlock_v1_public_shares__slug__unlock_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UnlockShareRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnlockShareResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_font_v1_render_fonts__filename__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                filename: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_resume_v1_render_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PreviewRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PreviewResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_resumes_v1_resumes_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeSummaryResponse"][];
                };
            };
        };
    };
    create_new_resume_v1_resumes_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateResumeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    import_resume_upload_v1_resumes_import_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_import_resume_upload_v1_resumes_import_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeImportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    import_pasted_resume_v1_resumes_import_text_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportTextRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeImportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_resume_v1_resumes__resume_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    save_resume_v1_resumes__resume_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateResumeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Stale version conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeConflictResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_resume_v1_resumes__resume_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    rename_resume_endpoint_v1_resumes__resume_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RenameResumeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    download_text_v1_resumes__resume_id__download__text_format__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
                text_format: "text" | "json";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    duplicate_resume_endpoint_v1_resumes__resume_id__duplicate_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    start_export_v1_resumes__resume_id__exports_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateExportRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeExportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_export_v1_resumes__resume_id__exports__job_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeExportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_ats_report_v1_resumes__resume_id__exports__job_id__ats_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AtsReport"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    restore_resume_endpoint_v1_resumes__resume_id__restore_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_share_links_v1_resumes__resume_id__share_links_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShareLinkResponse"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_share_link_v1_resumes__resume_id__share_links_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateShareLinkRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShareLinkResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_versions_v1_resumes__resume_id__versions_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeVersionSummaryResponse"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_version_v1_resumes__resume_id__versions__version__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
                version: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeVersionResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_share_link_v1_share_links__link_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                link_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_tailor_jobs_v1_tailor_jobs_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorJobResponse"][];
                };
            };
        };
    };
    start_tailor_job_v1_tailor_jobs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateTailorJobRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorJobResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_tailor_job_v1_tailor_jobs__job_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorJobResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    stream_tailor_job_events_v1_tailor_jobs__job_id__events_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_tailor_privacy_v1_tailor_jobs__job_id__privacy_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PrivacyReport"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    retry_job_v1_tailor_jobs__job_id__retry_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorJobResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_all_tailor_runs_v1_tailor_runs_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorRunResponse"][];
                };
            };
        };
    };
    start_tailor_run_v1_tailor_runs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateTailorRunRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorRunResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_tailor_run_v1_tailor_runs__run_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorRunResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_tailor_run_decision_v1_tailor_runs__run_id__decisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProposalDecisionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorRunResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    stream_tailor_run_events_v1_tailor_runs__run_id__events_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_tailor_run_privacy_v1_tailor_runs__run_id__privacy_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_retry_tailor_run_v1_tailor_runs__run_id__retry_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorRunResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_save_tailor_run_v1_tailor_runs__run_id__save_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveTailorRunRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaveTailorRunResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_retry_semantic_check_v1_tailor_runs__run_id__semantic_check_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RetrySemanticCheckRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TailorRunResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_templates_v1_templates_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateResponse"][];
                };
            };
        };
    };
    list_uploads_v1_uploads_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadedFileSummary"][];
                };
            };
        };
    };
    confirm_uploaded_file_v1_uploads_confirm_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmUploadRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadedFileSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    presign_upload_v1_uploads_presign_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PresignUploadRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PresignUploadResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_version_tree_v1_version_tree_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TreeNode"][];
                };
            };
        };
    };
    compare_versions_v1_version_tree_compare_get: {
        parameters: {
            query: {
                base_id: string;
                base_version: number;
                target_id: string;
                target_version: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompareResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_promotion_v1_version_tree_promotions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PromoteBulletRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PromoteBulletResponse"];
                };
            };
            /** @description The master has changed */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeConflictResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
}

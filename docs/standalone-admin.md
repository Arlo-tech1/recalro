# Standalone administration

Production entry: /admin.html. The admin portal has its own email/password login and per-tab session storage, separate from student login. It checks current user app metadata and the administrator-only overview RPC before rendering data. Do not add a public link to the student navigation. Legacy admin and Library review routes redirect to the dedicated portal.

Live sections: overview, student directory, Library approvals, content reports, AI usage, storage and system health. Mobile layout uses drawer navigation and responsive row cards. All moderation actions require confirmation. Student reporting remains in the student Library.

Roadmap is explicitly planned, not connected: granular admin roles and MFA, audit logs, user suspension/recovery/deletion, academic catalogue and past question management, CBT answer correction, flashcard and study guide moderation, AI quotas/queue/costs, storage quotas and cleanup telemetry, support tickets, announcements, growth analytics, privacy workflows, feature flags and potential billing.

Verification checklist: sign in as authorised admin and ordinary user, confirm only admin sees data; sign out from admin without affecting student session; verify each live section; review and report fixtures; test desktop and phone drawer/cards. Never use test passwords in source.
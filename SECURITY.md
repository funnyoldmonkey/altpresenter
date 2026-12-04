# Security policy

## Supported versions

Only the latest release gets security fixes. Please check that the problem still happens there before reporting it.

## Reporting a vulnerability

**Don't open a public issue.** Report security problems privately to the repository maintainer (Jall Fiel) or through the repository's **Security › Advisories** tab if enabled.

Include the version, the operating system, the steps to reproduce it and, if a file triggers it (a presentation, a video, a Bible module), that file or how to build one.

AltPresenter runs offline and opens files the operator chooses, so the areas where a report matters most are the ones that read those files (presentations, media, imported Bibles), the `worship://` protocol that serves them to the windows, and the IPC bridge between the windows and the main process.

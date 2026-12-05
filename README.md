# Folio — document scanner

A browser-based document scanner for capturing, enhancing, arranging, and exporting multi-page scans as PDFs. Camera access is optional: images can also be added from a device.

## Development

```sh
npm install
npm run dev
```

For camera access, use `localhost` or a secure HTTPS origin and grant camera permission.

## Checks

```sh
npm run typecheck
npm run lint
npm run test
npm run build
```

Pull requests and pushes to `main` run these checks in GitHub Actions. Image handling and PDF generation are client-side; files are not uploaded.

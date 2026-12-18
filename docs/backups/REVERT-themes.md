# Tema Yeniden Tasarımı — Geri Alma (Revert) Kılavuzu

- **Yedek tarihi:** 2026-12-18
- **Önceki Git commit SHA:** Yok (çalışma dizini bir Git deposu değil: `git rev-parse --is-inside-work-tree` → repo değil).
- **Yedek dosyaları:**
  - `docs/backups/themes-pre-redesign.ts.bak`
  - `docs/backups/index-pre-redesign.css.bak`

## Geri Alma Adımları

### a) Git varsa
```bash
git revert <tema-commit-sha>
# VEYA
git reset --hard themes-pre-redesign-2026-12-18
```

### b) Git yoksa (dosya yedeği ile)
1. Yedeklenen tema ve CSS dosyalarını geri kopyala:
   ```bash
   cp docs/backups/themes-pre-redesign.ts.bak src/data/themes.ts
   cp docs/backups/index-pre-redesign.css.bak src/index.css
   ```
2. `src/engine/libraryDb.ts`:
   - `DEFAULT_PREFS.preset` değerini `'midnight'` yap.
   - `loadPrefs` ve `savePrefs` içindeki `themeDefaultCrimsonV1` ve `presetMigrated` ile ilgili satırları kaldır.
3. `src/engine/linkDownloader.ts`:
   - Fallback prefs içindeki `preset: 'crimson'` satırını `preset: 'midnight'` yap.
4. `src/components/MorphTerminalModal.tsx`:
   - 3 yerdeki `'crimson'` fallback değerini `'midnight'` yap (`neofetch`/`sysinfo`/`status`, `theme list`, `prefs`).
5. Derlemeyi doğrula:
   ```bash
   npx tsc --noEmit && npm run build
   ```

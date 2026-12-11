# Deployment Guide for Al-Basar AI

## 📋 Prerequisites

1. GitHub repository: `moustafaali-prog/al-basar-ai`
2. GitHub Pages enabled in repository settings
3. Node.js 20.x installed locally

## 🚀 Manual Deployment

### Option A: Local build and push to gh-pages

```bash
# 1. Install gh-pages package (if not already installed)
npm install --save-dev gh-pages

# 2. Build the project
npm run build

# 3. Deploy to GitHub Pages
npm run deploy

# Or manually:
npm run build
npx gh-pages -d dist -b gh-pages -f
```

### Option B: Push main branch and let Actions handle it

```bash
# 1. Commit all changes
git add -A
git commit -m "Deploy v5.2: PWA update v35, 88→null sentinel, consent fix"

# 2. Push to main
git push origin main

# 3. GitHub Actions will automatically:
#    - Run npm run lint
#    - Run npm run build  
#    - Deploy to GitHub Pages
```

## ⚙️ GitHub Actions Workflow

The project has a `.github/workflows/deploy.yml` file that:

1. **Triggers on**: Push to `main` branch or manual dispatch
2. **Checks out code**
3. **Sets up Node.js 20** with npm caching
4. **Installs dependencies** with `npm ci`
5. **Runs lint check** with `npm run lint`
6. **Builds production** with `npm run build`
7. **Deploys to GitHub Pages** automatically

### Workflow Status

Check deployment status at:
https://github.com/moustafaali-prog/al-basar-ai/actions

## 📊 Verification After Deployment

### Verify the deployment succeeded:

1. Visit: https://moustafaali-prog.github.io/al-basar-ai/
2. Open browser DevTools **Console** - should show no errors
3. Check **Application** tab → **Service Workers**:
   - Status: "activated"
   - Cache name: "albasar-app-shell-v35"
   - Check: "Update on reload" (to test v35)

### Service Worker v35 Verification:

The new Service Worker includes:
- ✅ Cache version: v35
- ✅ SKIP_WAITING message listener
- ✅ No auto skipWaiting()
- ✅ Safe zero-data-loss updates

### Test PWA Update Flow:

1. Open app on Step 1 (protocol tab)
2. Navigate away and back - should trigger update check
3. Or close tab, wait a few seconds, reopen - update should be prompted
4. Tap "تحديث الآن" (Update Now) button if shown

## 🛠️ Troubleshooting

### Cache issues:
1. Hard refresh: **Ctrl+F5** (Windows) or **Cmd+Shift+R** (Mac)
2. Clear browser cache for the domain
3. Open DevTools → Application → Clear Storage → Clear site data

### 404 errors:
- Ensure `base: './'` is set in vite.config.ts (already configured)
- Check GitHub Pages settings: Settings → Pages → Source = `gh-pages` branch

### Build fails:
```bash
# Local verification before push
npm run lint
npm run build
npx tsx scripts/verify-v52-release.ts
```

### Service Worker not updating:
1. Check browser console for errors
2. Verify `sw.js` exists at root of deployed site
3. Check Network tab for SW registration

## 📝 Deployment Checklist

- [x] Lint check passes (`npm run lint`)
- [x] Build succeeds (`npm run build`)
- [x] Service Worker v35 deployed
- [x] All screenshots present in dist/
- [x] manifest.json and icons present
- [x] GitHub Actions workflow configured
- [x] GitHub Pages enabled (Settings → Pages → gh-pages branch)

## 🔄 Update Process (Future Releases)

1. Make code changes
2. Run local verification: `npm run lint && npm run build && npm run test:unit`
3. Commit and push: `git add -A && git commit -m "..." && git push origin main`
4. GitHub Actions handles deployment automatically
5. Check Actions tab for deployment status
6. Verify at https://moustafaali-prog.github.io/al-basar-ai/
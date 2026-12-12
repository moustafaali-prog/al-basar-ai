# Deployment Guide for Al-Basar AI v5.2

## 🚀 Manual Deployment to GitHub Pages

### Option 1: Using GitHub Web Interface (Recommended)

1. **Commit your changes**:
   ```bash
   git add -A
   git commit -m "v5.2: PWA update v35, 88→null sentinel, consent fix"
   git push origin main
   ```

2. **Create and push to gh-pages branch**:
   
   a. In GitHub, go to: https://github.com/moustafaali-prog/al-basar-ai/branches
   
   b. Click "New branch" or use command line:
   ```bash
   git checkout -b gh-pages
   git rm -r --cached .
   git add -f dist/
   git commit -m "Deploy v5.2: PWA update v35"
   git push -u origin gh-pages
   ```

3. **Enable GitHub Pages**:
   - Go to: https://github.com/mostafaali-prog/al-basar-ai/settings/pages
   - Source: `gh-pages` branch / `/ (root)`
   - Save

### Option 2: Local Deployment

```bash
# Install gh-pages (if not already installed)
npm install --save-dev gh-pages

# Build project
npm run build

# Deploy
npx gh-pages -d dist -f -b gh-pages
```

### Option 3: Manual File Upload

1. Run `npm run build` locally
2. Copy the `dist/` folder contents
3. Create a new branch named `gh-pages` on GitHub
4. Upload all files from `dist/` to the `gh-pages` branch
5. Enable GitHub Pages pointing to `gh-pages` branch

## 📋 What's New in v5.2

### PWA Updates (v35)
- ✅ Service Worker cache bumped to v35
- ✅ SKIP_WAITING message listener implemented
- ✅ No auto skipWaiting() - safe zero-data-loss updates
- ✅ Update pill appears when new version is waiting
- ✅ Draft auto-save/restore during updates
- ✅ Visibilitychange triggers update check
- ✅ 30-minute background update interval

### Code 88 Sentinel (Smart_LogMAR = null)
- ✅ `snellenLabelToLogmar()` function added
- ✅ Returns `null` for untestable (88) instead of 88
- ✅ Smart_LogMAR_OD/OS store `null` for 88
- ✅ Smart_Untestable_Flag correctly set to 1

### Bug Fixes
- ✅ Consent=0 CDSS path: `stepNextDisabled` bug fixed
- ✅ CDSS step allows proceeding when `consentFlashPhoto === 0`

### Repository Cleanup
- ✅ Deleted `tmp-*.json` files
- ✅ Deleted `tmp-*.png` files  
- ✅ Deleted `audit_part*.txt` files
- ✅ Deleted root `screenshots/` directory
- ✅ Updated `.gitignore` for `tmp-*` and `.env.local`

### Verification Scripts Added
- `scripts/.unit-probe.ts` - TypeScript unit assertions
- `scripts/verify-v52-release.ts` - Main verification script
- `scripts/verify-v52-release.mjs` - ES Module version
- `DEPLOY.md` - This deployment guide

## 🔍 Verification After Deployment

1. Visit: https://moustafaali-prog.github.io/al-basar-ai/
2. Hard refresh: **Ctrl+F5** (Windows) or **Cmd+Shift+R** (Mac)
3. Check DevTools → Application → Service Workers:
   - Cache name should be `albasar-app-shell-v35`
   - Status should be "activated"
4. Open Console - should show no errors

## 📂 Files Changed

```
.gitignore              (+18, -4)  Updated
package.json            (+7, -1)   Added deploy/test scripts
public/sw.js            (+24, -2)  v35 cache, SKIP_WAITING
src/App.tsx             (+148, -2) PWA hooks, update pill, 88→null
src/index.css           (+37, 0)   PWA update pill styles
src/utils/acuityMath.ts (+7, 0)   snellenLabelToLogmar()
tsconfig.json           (+2, -1)   Exclude verify script
.gitattributes          (new)      LF line endings
.github/workflows/      (new)      GitHub Actions (if permissions allow)
```

## ❓ Need Help?

After pushing changes, the GitHub Actions workflow should:
1. Run `npm run lint`
2. Run `npm run build`  
3. Deploy `dist/` to GitHub Pages

If the automated deployment doesn't work:
1. Check GitHub Actions tab for errors
2. Enable GitHub Pages in Settings → Pages
3. Use one of the manual deployment options above

---

**Ready for deployment! 🚀**
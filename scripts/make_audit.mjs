import fs from 'fs';
import path from 'path';

function makeAudit(outFile, files) {
  let out = '';
  files.forEach(f => {
    if (!fs.existsSync(f)) {
      out += `=== ${f} ===\n[Missing]\n\n`;
      return;
    }
    out += `=== ${f} ===\n`;
    out += fs.readFileSync(f, 'utf8') + '\n\n';
  });
  fs.writeFileSync(outFile, out, 'utf8');
  console.log(outFile + ' written');
}

const part1 = [
  'supabase/schema.sql',
  'supabase/quick-migration.sql',
  'src/utils/supabaseConfig.ts',
  'src/utils/supabaseAuth.ts',
  'src/utils/supabaseClient.ts',
  'src/utils/biometricAuth.ts',
  'src/utils/examinerProfile.ts',
  'src/utils/recordIdentity.ts',
  'src/components/CloudAuthModal.tsx',
  'src/components/AdminDashboard.tsx',
  'src/components/ExaminerRecordsPanel.tsx'
];

const part2 = [
  'src/types.ts',
  'src/utils/acuityMath.ts',
  'src/utils/ocularImageAnalysis.ts',
  'src/utils/imageCompress.ts',
  'src/utils/eyePhotoStore.ts',
  'src/components/RegistrationAndPaperStation.tsx',
  'src/components/AdaptiveAcuityStation.tsx',
  'src/components/OcularBiometryStation.tsx',
  'src/components/CDSSAndEmpathySimulator.tsx'
];

const part3 = [
  'index.html',
  'public/manifest.webmanifest',
  'public/sw.js',
  'src/App.tsx',
  'src/utils/useHardwareBackButton.ts',
  'src/utils/useInstallPrompt.ts',
  'src/components/InteractiveStudentTrainingModal.tsx',
  'src/components/MasterDatabaseAndStatistics.tsx'
];

makeAudit('audit_part1_auth.txt', part1);
makeAudit('audit_part2_clinical.txt', part2);
makeAudit('audit_part3_app.txt', part3);
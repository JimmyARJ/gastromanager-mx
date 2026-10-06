const fs = require('fs');

let appTs = fs.readFileSync('apps/api/src/app.module.ts', 'utf8');
if (!appTs.includes('RealtimeModule')) {
  appTs = appTs.replace("import { CocinaModule }", "import { RealtimeModule } from './modules/realtime/realtime.module';\nimport { CocinaModule }");
  appTs = appTs.replace("CocinaModule,", "CocinaModule, RealtimeModule,");
  fs.writeFileSync('apps/api/src/app.module.ts', appTs, 'utf8');
}
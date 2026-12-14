import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const region = 'us-east-1';
const stack = 'atipax-web';
const args = process.argv.slice(2);
const fromCi = args.includes('--ci');
const provision = args.includes('--provision');

function run(command, parameters, capture = false) {
  const options = { cwd: root, stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'], encoding: 'utf8' };
  const result = spawnSync(command, parameters, options);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' no pudo completar ' + parameters.slice(0, 2).join(' '));
  return result.stdout;
}

const aws = (params, capture) => run('aws', [...params, '--no-cli-pager', '--region', region], capture);
const json = (params) => JSON.parse(aws([...params, '--output', 'json'], true));

function readTarget() {
  if (fromCi) {
    return {
      BucketName: process.env.AWS_WEB_BUCKET,
      DistributionId: process.env.AWS_WEB_DISTRIBUTION_ID,
      SiteUrl: process.env.AWS_WEB_SITE_URL,
      SubscriptionArn: process.env.AWS_WEB_SUBSCRIPTION_ARN,
    };
  }
  const output = json(['cloudformation', 'describe-stacks', '--stack-name', stack]).Stacks[0].Outputs;
  return Object.fromEntries(output.map(({ OutputKey, OutputValue }) => [OutputKey, OutputValue]));
}

function verifyFreePlan({ DistributionId, SubscriptionArn }, account) {
  const arn = /^arn:aws:pricingplanmanager:[a-z0-9-]*:(\d{12}):subscription[:/][\w-]+$/.exec(SubscriptionArn);
  if (!arn) throw new Error('Falta el ARN de la suscripcion de Atipax.');
  if (arn[1] !== account) throw new Error('La suscripcion debe pertenecer a la cuenta AWS de la sesion.');
  const { subscription } = json(['pricing-plan-manager', 'get-subscription', '--arn', SubscriptionArn]);
  const distribution = 'arn:aws:cloudfront::' + account + ':distribution/' + DistributionId;
  if (subscription?.planFamily !== 'CloudFront' || subscription.planTier !== 'FREE' ||
      subscription.status !== 'ACTIVE' || subscription.scheduledChange || !subscription.resourceArns?.includes(distribution)) {
    throw new Error('Atipax solo publica cuando la distribucion tiene un plan CloudFront Free activo.');
  }
}

async function verifySite(site) {
  for (const route of ['/', '/kiosco/', '/login', '/activar-cuenta', '/pedido', '/admin/resumen', '/vendedor/pedidos/pendientes']) {
    await checkPage(site + route, 'dist/index.html');
  }
  await checkPage(site + '/kiosk-worker.js', 'dist/kiosk-worker.js');
  const index = readFileSync(new URL('../../dist/index.html', import.meta.url), 'utf8');
  for (const [, asset] of index.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)) {
    await checkPage(site + asset, 'dist' + asset);
  }
}

async function checkPage(url, file) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.headers.has('x-amz-cf-id') ||
      !Buffer.from(await response.arrayBuffer()).equals(readFileSync(new URL('../../' + file, import.meta.url)))) {
    throw new Error('La comprobacion de CloudFront fallo en ' + url);
  }
}

async function publish() {
  if (args.some((arg) => !['--ci', '--provision'].includes(arg)) || (fromCi && provision)) {
    throw new Error('Uso: node infra/aws/publish.mjs [--provision | --ci]');
  }

  const { Account } = json(['sts', 'get-caller-identity']);
  if (fromCi && (!process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_ANON_KEY)) {
    throw new Error('Faltan la URL y la clave publica de Supabase.');
  }
  if (provision) {
    const { accountPlanType } = json(['freetier', 'get-account-plan-state']);
    if (accountPlanType === 'FREE') throw new Error('CloudFront Free no admite cuentas AWS del tipo Free Tier.');
  }
  run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--base=/']);

  if (provision) {
    const provider = process.env.ATIPAX_GITHUB_OIDC_PROVIDER_ARN;
    aws(['cloudformation', 'deploy', '--stack-name', stack, '--template-file', 'infra/aws/web.json',
      '--capabilities', 'CAPABILITY_IAM', '--no-fail-on-empty-changeset',
      ...(provider ? ['--parameter-overrides', 'GitHubOidcProviderArn=' + provider] : [])]);
  }

  const target = readTarget();
  const { BucketName, DistributionId, SubscriptionArn, SiteUrl } = target;
  if (!BucketName || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(BucketName) || !/^[A-Z0-9]+$/.test(DistributionId) ||
      !/^https:\/\/[a-z0-9]+\.cloudfront\.net$/.test(SiteUrl) || !SubscriptionArn) {
    throw new Error('Faltan los datos de destino de CloudFormation.');
  }
  verifyFreePlan(target, Account);

  const bucket = 's3://' + BucketName + '/';
  aws(['s3','sync','dist/',bucket,'--exclude','index.html','--exclude','kiosk-worker.js','--cache-control','public,max-age=300','--only-show-errors']);
  for (const [file, type] of [
    ['index.html', 'text/html; charset=utf-8'],
    ['kiosk-worker.js', 'application/javascript; charset=utf-8'],
  ]) {
    aws(['s3','cp','dist/' + file,bucket + file,'--content-type',type,'--cache-control','no-cache','--only-show-errors']);
  }

  const { Invalidation } = json(['cloudfront','create-invalidation','--distribution-id',DistributionId,'--paths','/*']);
  aws(['cloudfront','wait','invalidation-completed','--distribution-id',DistributionId,'--id',Invalidation.Id]);
  await verifySite(SiteUrl);
  console.log('Atipax en AWS: ' + SiteUrl);
  console.log('Kiosco: ' + SiteUrl + '/kiosco/');
  if (target.MonitoringUrl) console.log('Metricas de trafico y errores: ' + target.MonitoringUrl);
}

publish().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

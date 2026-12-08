import { configureDrawings } from '@onigam/lab-kit/drawings';
import { strL } from '@onigam/lab-kit/i18n';
import { h, icon, ICONS, type AppContext, type LabDefinition } from '@onigam/lab-kit/ui';
import { ASSEMBLY } from './data/assembly';
import { CHAPTERS } from './data/chapters';
import { INSTALL } from './data/install';
import { LESSONS } from './data/lessons';
import { PARTS } from './data/parts';
import { SHEETS } from './drawings';
import { num, t, type UiKey } from './i18n/ui';
import { partActions } from './part-actions';
import { SimPanel } from './panels/sim';
import { RamSim } from './sim/engine';
import type { AlarmKey } from './sim/types';
import { createCatchmentScene, createRamScene, createSiteScene, createValveScene } from './three';

// The lab described to the kit. Edit the content here and in src/data, src/three, src/sim, src/drawings;
// the kit supplies the whole application frame (see BRIEF.md: the frame is locked).

configureDrawings({ project: { fr: 'LABO DU BÉLIER HYDRAULIQUE', en: 'HYDRAULIC RAM LAB' } });

const SEVERE_ALARMS = new Set<AlarmKey>([
  'stalledTank',
  'stalledStuck',
  'noDelivery',
  'valveOpen',
  'softPipe',
  'gateClosed',
  'heldShut',
]);

/** Text of an alarm chip, with the figure that triggers it when there is one. */
function alarmLabel(sim: RamSim, key: AlarmKey): string {
  const s = sim.state;
  const text = t(`alarm_${key}` as UiKey);
  switch (key) {
    // the ratio stays on one line in a narrow chip
    case 'pipeShort':
      return `${text} (L/h\u00a0=\u00a0${num(s.lengthRatio, 1)})`;
    case 'headHigh':
      return `${text} (H/h\u00a0=\u00a0${num(s.liftRatio, 1)})`;
    case 'tankLow':
      return `${text} (${num(Math.ceil(s.hoursToEmpty))} h)`;
    default:
      return text;
  }
}

/** The "Sources" panel: notice, warnings, credits and links, chapters of the main video. */
function about(ctx: AppContext<RamSim>): HTMLElement[] {
  const fr = document.documentElement.lang !== 'en';
  const link = (href: string, label: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
  const li = (href: string, label: string, note: string) => h('li', {}, link(href, label), ' — ', note);
  return [
    h('div', { class: 'callout callout--tip' }, h('span', {}, t('disclaimer'))),
    h('div', { class: 'callout callout--tip' }, h('span', {}, t('genericRam'))),
    h('div', { class: 'callout callout--warn' }, icon(ICONS.warn, 16), h('span', {}, t('safety'))),
    h('div', { class: 'callout callout--warn' }, icon(ICONS.warn, 16), h('span', {}, t('legal'))),
    h(
      'p',
      {},
      fr ? 'Source principale : ' : 'Main source: ',
      link(
        'https://www.youtube.com/watch?v=mc0gq5rObcM',
        '« Création clapet de choc pour que notre bélier hydraulique ne s’arrête plus »',
      ),
      fr
        ? ' — L’énergie partout (première publication en 2022, remise en ligne en 2024), qui remercie Didier Nebreda pour ses conseils sur les béliers. Aucune image de la vidéo n’est reprise.'
        : ' — L’énergie partout (first published in 2022, re-uploaded in 2024), who thanks Didier Nebreda for his advice on rams. No footage from the video is reused.',
    ),
    h('h3', { class: 'section-title' }, t('chapters')),
    h(
      'ul',
      { class: 'chapters' },
      ...CHAPTERS.map(([ts, f, e]) => h('li', {}, link(ctx.videoUrl(ts), ts), ' ', fr ? f : e)),
    ),
    h(
      'ul',
      { class: 'links' },
      li(
        'https://www.youtube.com/watch?v=_6331LAYAA0',
        'Bernard Le Poder',
        fr
          ? 'un bélier de potager (5 m³ par jour à 15 m), trois montages successifs (clapets de 1″ et 1¼″)'
          : 'a vegetable-garden ram (5 m³ a day at 15 m), three successive builds (1″ and 1¼″ valves)',
      ),
      li(
        'https://www.youtube.com/watch?v=WMldjNyxNWk',
        'Média24',
        fr ? 'le principe, les pièces, l’invention' : 'the principle, the parts, the invention',
      ),
      li(
        'https://content.ces.ncsu.edu/hydraulic-ram-pumps',
        'NC State Extension',
        fr
          ? 'formule de refoulement, conduite motrice, tableau de dimensionnement'
          : 'delivery formula, drive pipe, sizing table',
      ),
      li(
        'https://fmc-nitk.vlabs.ac.in/exp/hydraulic-ram/theory.html',
        'NITK virtual labs',
        fr ? 'rendements d’Aubuisson et de Rankine' : 'D’Aubuisson and Rankine efficiencies',
      ),
      li(
        'https://sswm.info/sites/default/files/reference_attachments/PRACTICAL%20ACTION%204000%20Hydraulic%20Ram%20Pumps.pdf',
        'Practical Action',
        fr
          ? 'fiche technique : crépine, massif de fondation, clapet noyé, réserve (copie hébergée par SSWM)'
          : 'technical brief: strainer, foundation, drowned valve, tank (copy hosted by SSWM)',
      ),
      li(
        'https://sswm.info/index.php/node/4546',
        'Oxfam',
        fr
          ? 'fiche technique « Protection de source » : regard, trop-plein, vidange, vanne de sortie'
          : 'technical brief “Spring protection”: spring box, overflow, washout, outlet gate valve',
      ),
      li(
        fr ? 'https://fr.wikipedia.org/wiki/B%C3%A9lier_hydraulique' : 'https://en.wikipedia.org/wiki/Hydraulic_ram',
        'Wikipedia',
        fr ? 'histoire et ordres de grandeur' : 'history and orders of magnitude',
      ),
    ),
    h('p', { class: 'hint' }, 'Three.js · TypeScript · Vite — MIT'),
  ];
}

export const lab: LabDefinition<RamSim> = {
  id: 'ram-pump-lab',
  brand: {
    title: { fr: 'LABO DU BÉLIER HYDRAULIQUE', en: 'HYDRAULIC RAM LAB' },
    tagline: strL('tagline'),
  },
  sim: new RamSim(),
  defaultScene: 'site',
  video: { id: 'mc0gq5rObcM' },
  // spoken guide: audio and subtitles generated from narration/<lang>.json (see narration/README.md)
  narration: { manifest: 'audio/{lang}/manifest.json' },
  parts: PARTS,
  scenes: [
    {
      id: 'site',
      label: strL('sceneSite'),
      module: createSiteScene(),
      cutaway: false,
      xrayNeedsSelection: true,
      stepFrame: { padding: 1.5, minRadius: 4 },
      overview: {
        title: { fr: 'Un bélier hydraulique, à quoi ça sert ?', en: 'What is a hydraulic ram for?' },
        text: {
          fr: 'Un **bélier hydraulique** est une pompe à eau **sans moteur, sans électricité, sans carburant**. L’eau d’une source tombe de quelques mètres ; un clapet la stoppe net une centaine de fois par minute, et chaque coup pousse un peu d’eau **bien plus haut**. Seule une petite part monte, le reste ressort au pied de la machine.\n\nCe labo reconstitue l’installation de la vidéo de L’énergie partout (7,5 m de chute, 65 m de montée, environ 500 L par jour). **Pour commencer** : « Voir le bélier », puis **Simulation** pour le voir battre au ralenti. **Pour comprendre** : les **Leçons**. **Pour voir comment c’est fait** : **Montage** et **Installation**. Reconstitution pédagogique, pas un plan à suivre.',
          en: 'A **hydraulic ram** is a water pump with **no motor, no electricity and no fuel**. Spring water falls a few metres; a valve stops it dead about a hundred times a minute, and each blow pushes a little water **much higher**. Only a small share rises; the rest leaves at the foot of the machine.\n\nThis lab rebuilds the installation of the L’énergie partout video (7.5 m of fall, 65 m of lift, about 500 L a day). **To start**: “See the ram”, then **Simulation** to watch it beat in slow motion. **To understand**: the **Lessons**. **To see how it is made**: **Assembly** and **Installation**. An educational reconstruction, not a plan to follow.',
        },
        actions: [
          { label: strL('goRam'), scene: 'ram', primary: true },
          { label: strL('goCatchment'), scene: 'catchment' },
        ],
      },
    },
    {
      id: 'catchment',
      label: strL('sceneCatchment'),
      module: createCatchmentScene(),
      partPadding: 2.2,
      stepFrame: { padding: 1.5, minRadius: 0.3 },
      // the shells that X-ray makes transparent while nothing is selected, so the water and the pipes show
      xrayShell: (id) => ['tank-shell', 'tank-lid', 'spring-box'].includes(id),
      overview: {
        title: { fr: 'Le captage et la réserve tampon', en: 'The spring box and the buffer tank' },
        text: {
          fr: 'La **source** arrive dans un **regard de captage**, puis dans la **réserve tampon** qui alimente la **conduite motrice**. Quand le bélier consomme plus d’eau que la source n’en donne, cette réserve se vide : c’est ce qui arrêtait le bélier de la vidéo.',
          en: 'The **spring** flows into a **spring box**, then into the **buffer tank** that feeds the **drive pipe**. When the ram uses more water than the spring gives, this tank empties: that is what kept stopping the video’s ram.',
        },
        actions: [{ label: strL('goSite'), scene: 'site', primary: true }],
      },
    },
    {
      id: 'ram',
      label: strL('sceneRam'),
      module: createRamScene(),
      partPadding: 2.2,
      stepFrame: { padding: 1.6, minRadius: 0.07 },
      // the shells that X-ray makes transparent while nothing is selected, so the valves and the water show
      xrayShell: (id) => ['ram', 'air-chamber', 'waste-valve'].includes(id),
      overview: {
        title: { fr: 'Le bélier hydraulique', en: 'The hydraulic ram' },
        text: {
          fr: 'Un **clapet de choc** qui claque, un **clapet anti-retour**, une **cloche à air** : l’eau de la conduite motrice, stoppée net, pousse une petite partie d’elle-même beaucoup plus haut. Lancez la simulation pour voir le cycle.',
          en: 'A **waste valve** that slams shut, a **delivery check valve**, an **air chamber**: water in the drive pipe, stopped dead, pushes a small part of itself much higher. Run the simulation to watch the cycle.',
        },
        actions: [
          { label: strL('goValve'), scene: 'valve', primary: true },
          { label: strL('goSite'), scene: 'site' },
        ],
      },
    },
    {
      id: 'valve',
      label: strL('sceneValve'),
      module: createValveScene(),
      partPadding: 2.2,
      stepFrame: { padding: 1.6, minRadius: 0.03 },
      // the housings that X-ray makes transparent while nothing is selected, so the seat and the head show
      xrayShell: (id) =>
        ['base-plate', 'valve-socket', 'valve-reducer', 'valve-nipple', 'valve-sleeve', 'valve-guide'].includes(id),
      overview: {
        title: { fr: 'Le clapet de choc', en: 'The waste valve' },
        text: {
          fr: 'Le clapet de choc, d’après celui de la vidéo (version simplifiée), fait de **raccords de plomberie**, un **doigt de gant** inox, une **tige** et un **poids** taillé dans une barre d’armature. Tout le réglage du bélier se joue ici : la **course** et le **poids** décident du rythme et de la consommation.',
          en: 'The waste valve, after the video’s (simplified), made from **plumbing fittings**, a stainless **thermowell**, a **stem** and a **weight** cut from a rebar bar. All the tuning of the ram happens here: the **stroke** and the **weight** set the rhythm and the consumption.',
        },
        actions: [{ label: strL('goRam'), scene: 'ram', primary: true }],
      },
    },
  ],
  partLinks: {
    'ram-pit': { scene: 'ram', label: strL('goRam') },
    'waste-valve': { scene: 'valve', label: strL('goValve') },
    spring: { scene: 'catchment', label: strL('goCatchment') },
    'buffer-tank': { scene: 'catchment', label: strL('goCatchment') },
  },
  guides: {
    // the build crosses two worlds: the waste valve is made in the `valve` world, then fitted on the ram
    assembly: { scene: 'valve', steps: ASSEMBLY },
    // the installation starts and ends on the site; the catchment steps play in the `catchment` world
    install: { scene: 'site', steps: INSTALL },
  },
  lessons: { items: LESSONS, intro: strL('lessonsIntro') },
  plans: {
    sheets: SHEETS,
    groups: [
      { id: 'ram', label: strL('groupRam') },
      { id: 'valve', label: strL('groupValve') },
      { id: 'hydraulic', label: strL('groupHydraulic') },
      { id: 'site', label: strL('groupSite') },
    ],
    intro: strL('plansIntro'),
  },
  partActions,
  simPanel: (ctx: AppContext<RamSim>) => new SimPanel(ctx),
  strip: {
    values: (sim) => {
      const s = sim.state;
      return [
        { label: t('liveRate'), value: num(s.strokesPerMin), unit: t('unitPerMin') },
        { label: t('liveDeliveredStrip'), value: num(s.deliveredPerDay), unit: t('unitPerDay'), cls: 'live--water' },
        { label: t('liveEfficiency'), value: num(s.etaD * 100), unit: '%' },
        { label: t('liveTankStrip'), value: num(s.tankLevel * 100), unit: '%', cls: 'live--water' },
        { label: t('liveDriveStrip'), value: num(s.driveFlow, 1), unit: 'L/min' },
      ];
    },
    // the simulated time of day (the run starts at 08:00) and the day
    clock: (sim) => {
      const s = sim.state;
      const hour = Math.floor(s.hour);
      const minute = Math.floor((s.hour - hour) * 60);
      return {
        time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        sub: `${t('clockDay')} ${s.day + 1}`,
      };
    },
    alarms: (sim) =>
      sim.state.alarms.map((key) => ({
        key,
        label: alarmLabel(sim, key),
        severe: SEVERE_ALARMS.has(key),
      })),
  },
  about,
};

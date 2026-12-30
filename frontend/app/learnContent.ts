import cycleImage from './assets/learn/cycle.webp'
import periodBloodClotsImage from './assets/learn/period-blood-clots.webp'
import periodPainImage from './assets/learn/period-pain.webp'
import headachesImage from './assets/learn/headaches.webp'
import fatigueImage from './assets/learn/fatigue.webp'
import bloatingImage from './assets/learn/bloating.webp'
import tenderBreastsImage from './assets/learn/tender-breasts.webp'
import backacheImage from './assets/learn/backache.webp'
import nauseaImage from './assets/learn/nausea.webp'
import acneImage from './assets/learn/acne.webp'
import jointMuscleAchesImage from './assets/learn/joint-muscle-aches.webp'
import hotFlashesImage from './assets/learn/hot-flashes.webp'
import dizzinessImage from './assets/learn/dizziness.webp'
import contraceptionImage from './assets/learn/contraception.webp'
import findingCareImage from './assets/learn/finding-care.webp'

interface Section {
  heading: string
  text: string
}

export interface Topic {
  id: string
  category: string
  title: string
  image: string
  preview: string[]
  publisher: string
  intro: string
  sections: Section[]
  sources: { label: string; url: string }[]
  review?: 'pending' | { by: string; on: string }
}

const cycleTopic: Topic = {
  id: 'cycle',
  category: 'Periods',
  title: 'Understanding your menstrual cycle',
  image: cycleImage,
  preview: [
    'Day 1 of your cycle is the first day of your period.',
    'Cycle length is the time between the starts of two periods.',
    'Cycles can be shorter or longer than 28 days.',
  ],
  publisher: 'MedlinePlus',
  intro: 'Your period begins when the lining of your uterus sheds. The first day of bleeding is day one of your cycle. The day before your next period starts is the last day of that cycle.',
  sections: [
    {
      heading: 'How to count the days',
      text: 'Suppose your period starts on May 3, you bleed for five days, and your next period starts on May 31. Your period lasted five days. Your cycle lasted 28. Eile counts from the start dates you record, so if you skip logging a period, the gap between entries may cover more than one cycle.',
    },
    {
      heading: 'What happens between periods?',
      text: 'As an egg matures in an ovary, the lining of the uterus thickens. When the ovary releases the egg, that’s called ovulation. If pregnancy doesn’t happen, hormone levels fall and the lining comes away as your next period. The timing of ovulation varies. Dates on a calendar alone can’t tell you exactly when it happened.',
    },
    {
      heading: 'How much can it vary?',
      text: 'Healthy cycles can be shorter or longer than 28 days. Your own pattern can also change, especially in the first few years after periods start or while breastfeeding.',
    },
    {
      heading: 'What to bring up at an appointment',
      text: 'If your bleeding becomes much heavier, your pain is severe, or your cycle changes a lot from what you’re used to, talk with a healthcare professional. Bring your recorded start dates if you have them. It can also help to say how long you bled and whether the symptoms affected your usual activities.',
    },
  ],
  sources: [
    { label: 'MedlinePlus · Menstruation', url: 'https://medlineplus.gov/menstruation.html' },
    { label: 'NHS · Periods and fertility in the menstrual cycle', url: 'https://www.nhs.uk/conditions/periods/fertility-in-the-menstrual-cycle/' },
  ],
}

export const topics: Topic[] = [
  cycleTopic,
  {
    id: 'period-blood-clots',
    category: 'Periods',
    title: 'Blood clots during your period',
    image: periodBloodClotsImage,
    preview: [
      'Clots can happen during a period, especially when the flow is heavy.',
      'Large clots or bleeding that lasts more than a week are worth discussing with a clinician.',
    ],
    publisher: 'Mayo Clinic, NHS and healthdirect',
    intro: 'You might notice clumps of blood on a pad, in a menstrual cup or in the toilet during your period. How much you’re bleeding and how you feel matter even if you see only small clots or none at all.',
    sections: [
      {
        heading: 'Why clots can happen',
        text: 'Clots can occur on heavier days. Heavy periods have several possible causes, including fibroids, some bleeding disorders and medicines such as blood thinners. The size or number of clots alone can’t tell you why you’re bleeding. Bring up any change from your usual flow when you talk to a clinician.',
      },
      {
        heading: 'What to write down',
        text: 'In Menstrual flow, you can record whether you saw clots and, if you want, add a rough count and the size of the largest one. If you’re keeping notes for an appointment, include how long you bled and how often you had to change your pad or tampon or empty your cup.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Talk to a clinician if you pass clots wider than about 2.5 cm, bleed for more than a week or regularly have to change your plans because of heavy flow. Mention if you’ve been feeling unusually tired. Heavy periods can lead to iron deficiency anaemia.',
      },
      {
        heading: 'Call emergency services now',
        text: 'Call if you’re bleeding heavily and feel like you might pass out. If you might be pregnant, call if the bleeding is heavy or you also have severe belly pain, shoulder pain or feel faint.',
      },
      {
        heading: 'Contact urgent care promptly',
        text: 'If you don’t have the emergency signs above, contact an urgent care service if you’re soaking through a pad or tampon every hour. If you might be pregnant, get urgent advice even for light bleeding or spotting.',
      },
    ],
    sources: [
      { label: 'Mayo Clinic · Blood clots during menstruation', url: 'https://www.mayoclinic.org/diseases-conditions/menorrhagia/expert-answers/blood-clots-during-menstruation/faq-20058401' },
      { label: 'NHS · Heavy periods', url: 'https://www.nhs.uk/conditions/heavy-periods/' },
      { label: 'NHS · Vaginal bleeding in pregnancy', url: 'https://www.nhs.uk/pregnancy/common-symptoms/vaginal-bleeding/' },
      { label: 'healthdirect · Vaginal bleeding', url: 'https://www.healthdirect.gov.au/conditions/female-health/vaginal-bleeding' },
    ],
  },
  {
    id: 'period-pain',
    category: 'Symptoms',
    title: 'Period pain',
    image: periodPainImage,
    preview: [
      'Cramps can start just before your period or when bleeding begins.',
      'A warm bath or a wrapped hot water bottle may ease cramps.',
      'Talk to a clinician if pain regularly disrupts your day.',
    ],
    publisher: 'NHS',
    intro: 'Cramps can start before you see any bleeding or around the time your period begins. You might feel a dull ache or a sharper pain low in your belly. The pain can spread to your lower back or thighs.',
    sections: [
      {
        heading: 'What might ease cramps',
        text: 'Try a warm bath or shower, or hold a wrapped hot water bottle against your lower belly. Gentle movement, such as walking, may help if it feels comfortable. A pharmacist can help you check whether an over-the-counter pain reliever is suitable for you.',
      },
      {
        heading: 'When pain gets in the way',
        text: 'Book an appointment if cramps regularly cause you to miss work or school, wake you up, or stop you from doing things you usually do. Tell the clinician if your periods have become heavier or more painful, or if you’ve noticed bleeding between periods. Conditions such as endometriosis or fibroids can sometimes cause period pain.',
      },
      {
        heading: 'When to get help sooner',
        text: 'Seek urgent medical advice if your period or pelvic pain is severe or worse than usual and pain relief hasn’t helped. If you can, tell the person helping you when the pain started and what you’ve already tried.',
      },
    ],
    sources: [{ label: 'NHS · Period pain', url: 'https://www.nhs.uk/symptoms/period-pain/' }],
  },
  {
    id: 'headaches',
    category: 'Symptoms',
    title: 'Headaches',
    image: headachesImage,
    preview: [
      'Some people notice headaches around the start of their period.',
      'If headaches keep coming back, book an appointment and bring any notes you have.',
    ],
    publisher: 'NHS and Mayo Clinic',
    intro: 'Stress, missed meals and dehydration can contribute to headaches. Hormone changes around a period can also trigger migraines in some people. A single entry gives you a date to refer back to. It can’t tell you what caused the pain.',
    sections: [
      {
        heading: 'What to write down',
        text: 'If you notice a pattern, jot down when the pain started, how long it lasted and where you were in your cycle. Note anything that came with it, such as nausea or sensitivity to light. Bring your notes if you see a clinician.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Talk to a clinician if your headaches keep coming back or if the pain is getting worse or isn’t improving with your usual care.',
      },
      {
        heading: 'When to get urgent help',
        text: 'Get urgent medical advice if you have a headache with vomiting or new eye or vision problems, or if the pain starts or worsens when you cough, bend over or exercise.',
      },
      {
        heading: 'When to get emergency help',
        text: 'Call local emergency services if a very severe headache comes on suddenly or if you have a headache with new weakness, trouble speaking, vision loss, a seizure or confusion.',
      },
    ],
    sources: [
      { label: 'NHS · Headaches', url: 'https://www.nhs.uk/symptoms/headaches/' },
      { label: 'Mayo Clinic · Headaches and hormones', url: 'https://www.mayoclinic.org/diseases-conditions/chronic-daily-headaches/in-depth/headaches/art-20046729' },
    ],
  },
  {
    id: 'fatigue',
    category: 'Symptoms',
    title: 'Fatigue',
    image: fatigueImage,
    preview: [
      'You may feel more tired than usual in the days before your period.',
      'Talk to a clinician if tiredness lasts a few weeks or gets in the way of your day.',
    ],
    publisher: 'NHS',
    intro: 'Fatigue is that worn-out feeling that can make everyday tasks harder. Some people notice it before their period starts. Poor sleep, stress or illness can leave you feeling tired at other times, too.',
    sections: [
      {
        heading: 'What to write down',
        text: 'Log Fatigue on the days you feel worn out. If you add a daily note, jot down how you slept and what felt harder than usual. Looking back over a couple of cycles may help you see whether it starts before your period and eases once bleeding begins.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Talk to a clinician if you’ve felt tired for a few weeks without a clear reason or if it’s affecting your usual activities. Tell them if your periods are heavy. Losing a lot of blood during periods can cause iron deficiency anaemia, which can leave you feeling tired. A blood test can help check for it.',
      },
      {
        heading: 'When to get help sooner',
        text: 'Get urgent medical advice if you’re more short of breath than usual. Call local emergency services if you’re struggling to breathe or your chest feels tight or heavy with the breathlessness.',
      },
    ],
    sources: [
      { label: 'NHS · Tiredness and fatigue', url: 'https://www.nhs.uk/symptoms/tiredness-and-fatigue/' },
      { label: 'NHS · Premenstrual syndrome', url: 'https://www.nhs.uk/conditions/pre-menstrual-syndrome/' },
      { label: 'NHS · Iron deficiency anaemia', url: 'https://www.nhs.uk/conditions/iron-deficiency-anaemia/' },
      { label: 'NHS · Shortness of breath', url: 'https://www.nhs.uk/symptoms/shortness-of-breath/' },
    ],
  },
  {
    id: 'bloating',
    category: 'Symptoms',
    title: 'Bloating',
    image: bloatingImage,
    preview: [
      'Your belly may feel full or tight around the time of your period.',
      'If bloating keeps coming back or doesn’t go away, talk to a clinician.',
    ],
    publisher: 'NHS and NIDDK',
    intro: 'Bloating is a feeling of fullness or pressure in your belly. Your belly might look bigger than usual, or it might look the same. Some people notice bloating before or during their period. Gas and constipation can cause it, too.',
    sections: [
      {
        heading: 'What to write down',
        text: 'Log Bloating on the days you feel it. A short note can help you remember whether it started after a meal or around the start of your period. If you were constipated or had diarrhoea, jot that down too. Bring the notes you have if you see a clinician.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Make an appointment if you feel bloated often or it doesn’t go away. Tell the clinician if you’ve lost weight without trying or noticed blood in your stool.',
      },
      {
        heading: 'When to get help sooner',
        text: 'Get urgent medical advice if you’re bloated and also have belly pain, vomiting or a fever, or if you can’t pass stool or gas. Get emergency help if your belly is swollen and you develop sudden, severe pain or vomit blood.',
      },
    ],
    sources: [
      { label: 'NHS · Bloating', url: 'https://www.nhs.uk/symptoms/bloating/' },
      { label: 'NHS · Premenstrual syndrome', url: 'https://www.nhs.uk/conditions/pre-menstrual-syndrome/' },
      { label: 'NIDDK · Symptoms and causes of gas in the digestive tract', url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/gas-digestive-tract/symptoms-causes' },
    ],
  },
  {
    id: 'tender-breasts',
    category: 'Symptoms',
    title: 'Tender breasts',
    image: tenderBreastsImage,
    preview: [
      'Both breasts can feel sore or heavy before your period.',
      'Book an appointment if the pain isn’t improving or stays in one spot.',
    ],
    publisher: 'NHS and Mayo Clinic',
    intro: 'Your breasts may feel sore to touch, heavy or achy. Hormone changes during your cycle can make both breasts tender in the week or two before your period. If the soreness is linked to your period, it usually eases once bleeding starts or by the time it ends.',
    review: 'pending',
    sections: [
      {
        heading: 'What else can cause tenderness',
        text: 'Breasts can feel tender in early pregnancy or when you take certain medicines, such as the contraceptive pill. A breast cyst, a breast infection or a strained chest muscle can also cause pain in this area.',
      },
      {
        heading: 'What to write down',
        text: 'Log Tender breasts on the days you notice it. In a daily note, you can record when it started and eased, whether it affected one breast or both, and whether you could point to one sore spot. Note any other changes you noticed or if the pain disrupted your sleep or daily activities. Looking back at your period dates may help you spot a pattern. Timing alone can’t tell you the cause or confirm pregnancy. A day without an entry leaves a gap in the record.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Book an appointment if the pain is new for you, isn’t improving, keeps getting worse, stays in one spot or disrupts your sleep or usual activities. Book an appointment if you find a new lump or notice nipple discharge, a change in how your nipple looks or dimpling of the skin.',
      },
      {
        heading: 'When to get urgent help',
        text: 'Get urgent medical advice if breast pain comes with a high fever or chills, or if part of the breast becomes hot, swollen or changes colour. The skin may look red or darker than usual.',
      },
      {
        heading: 'When to call emergency services',
        text: 'Call local emergency services if you have sudden pain or pressure inside your chest that doesn’t go away, or chest pain with shortness of breath, sweating or light-headedness.',
      },
    ],
    sources: [
      { label: 'NHS · Breast pain (reviewed 23 October 2026)', url: 'https://www.nhs.uk/symptoms/breast-pain/' },
      { label: 'Mayo Clinic · Breast pain (page dated 10 September 2026)', url: 'https://www.mayoclinic.org/diseases-conditions/breast-pain/symptoms-causes/syc-20350423' },
      { label: 'NHS · Chest pain (reviewed 8 August 2023)', url: 'https://www.nhs.uk/symptoms/chest-pain/' },
    ],
  },
  {
    id: 'backache',
    category: 'Symptoms',
    title: 'Backache',
    image: backacheImage,
    preview: [
      'Period cramps can spread to your lower back just before or during your period.',
      'Talk to a clinician if back pain is getting in the way of daily life or hasn’t improved after a few weeks.',
    ],
    publisher: 'NHS and Mayo Clinic',
    intro: 'Back pain can feel like a dull ache or a sharp pain. You may feel it in one spot or down a leg. Lifting something heavy or moving awkwardly can strain the muscles in your back. A disc pressing on a nerve can also cause pain, and sometimes the cause is hard to pin down.',
    review: 'pending',
    sections: [
      {
        heading: 'Around your period',
        text: 'When the womb tightens around the start of your period, cramps can spread from your lower belly to your back or thighs. Conditions such as endometriosis can also cause painful periods. If backache keeps turning up around the same time in your cycle, your log may help you spot that pattern. Timing alone can’t tell you what’s causing the pain.',
      },
      {
        heading: 'What to write down',
        text: 'Log Backache on the days you feel it. In a daily note, jot down where the pain is, when it started, how long it lasted and whether it spread down a leg. Mention what you were doing when it began, what made it better or worse, and whether you also had cramps or bleeding. A day without an entry leaves a gap in the record.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Book an appointment if the pain gets in the way of everyday activities, hasn’t improved after a few weeks or is worse at night. Tell the clinician if your periods have also become heavier or more painful, or if you bleed between periods.',
      },
      {
        heading: 'When to get urgent help',
        text: 'Get urgent medical advice if severe back pain comes on suddenly, the pain gets worse quickly, or you feel feverish, shivery or generally unwell with it.',
      },
      {
        heading: 'When to call emergency services',
        text: 'Call local emergency services if your back pain starts after a serious accident or comes with chest pain. Also call if you have pain, tingling, numbness or weakness in both legs, lose feeling around your genitals or anus, have new trouble peeing, or lose control of your bladder or bowels.',
      },
    ],
    sources: [
      { label: 'NHS · Back pain (reviewed 5 March 2026)', url: 'https://www.nhs.uk/conditions/back-pain/' },
      { label: 'NHS · Period pain (reviewed 18 March 2026)', url: 'https://www.nhs.uk/symptoms/period-pain/' },
      { label: 'Mayo Clinic · Back pain (page dated 26 September 2024)', url: 'https://www.mayoclinic.org/diseases-conditions/back-pain/symptoms-causes/syc-20369906' },
    ],
  },
  {
    id: 'nausea',
    category: 'Symptoms',
    title: 'Nausea',
    image: nauseaImage,
    preview: [
      'You may feel sick to your stomach around the start of your period, especially if you have cramps.',
      'Book an appointment if nausea keeps coming back or hasn’t improved after a few days.',
    ],
    publisher: 'NHS and MedlinePlus',
    intro: 'Nausea is the feeling that you might throw up. You can feel queasy without vomiting. A stomach bug, food poisoning, migraine, some medicines and early pregnancy can all make you feel sick.',
    review: 'pending',
    sections: [
      {
        heading: 'Around your period',
        text: 'Nausea can come with cramps just before or during your period. If you log both symptoms, you may notice they tend to show up together. Even if the timing repeats, the log can’t tell you what caused the nausea or whether you’re pregnant.',
      },
      {
        heading: 'What to write down',
        text: 'Log Nausea on the days you feel it. In a daily note, jot down when it started, how long it lasted and whether you vomited or could keep fluids down. It can help to record cramps, a headache or diarrhoea, or mention a medicine you recently started. A day without an entry leaves a gap in the record.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Book an appointment if the nausea keeps coming back or hasn’t improved after a few days. Bring any notes you’ve kept about when it happens and what else you feel at the time.',
      },
      {
        heading: 'When to get urgent help',
        text: 'Get urgent medical advice if you keep vomiting and can’t keep fluids down, or if vomiting lasts more than two days. Vomiting can leave you dehydrated.',
      },
      {
        heading: 'When to call emergency services',
        text: 'Call local emergency services if you suddenly feel sick and have chest pressure or shortness of breath. Get emergency help if you vomit blood or something that looks like coffee grounds, or have sudden, severe pain in your belly.',
      },
    ],
    sources: [
      { label: 'NHS · Feeling sick (nausea) (reviewed 17 November 2023)', url: 'https://www.nhs.uk/symptoms/feeling-sick-nausea/' },
      { label: 'MedlinePlus · Period pain (updated 12 August 2024)', url: 'https://medlineplus.gov/periodpain.html' },
      { label: 'NHS · Diarrhoea and vomiting (reviewed 21 December 2023)', url: 'https://www.nhs.uk/symptoms/diarrhoea-and-vomiting/' },
    ],
  },
  {
    id: 'acne',
    category: 'Symptoms',
    title: 'Acne',
    image: acneImage,
    preview: [
      'Breakouts can flare in the days before a period.',
      'Book an appointment if spots are deep, painful or leaving scars.',
    ],
    publisher: 'NHS, Canadian Dermatology Association, NICE, Cleveland Clinic and FDA',
    intro: 'Acne starts when oil and dead skin cells block the tiny openings where hairs grow. You might see blackheads, whiteheads or pimples, or feel deeper, sore lumps under the skin. Acne often shows up on the face, chest or back. Some medicines and oily skin or hair products can also contribute to breakouts.',
    review: 'pending',
    sections: [
      {
        heading: 'Why breakouts can flare before a period',
        text: 'Hormone changes during the menstrual cycle can contribute to breakouts. If spots keep flaring just before your period, your log can help you spot that timing. The pattern alone can’t tell you what caused the spots or whether you have a hormone condition. A day without a log tells you nothing about how your skin was that day.',
      },
      {
        heading: 'What to write down',
        text: 'Log Acne / skin on days you notice a breakout or a flare. In a daily note, you can jot down where the spots are, whether they hurt and how long they last. Note when your period starts and when you start a new skin or hair product or change a medicine. Bring any notes you have if you see a clinician.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Talk to a clinician if your breakouts aren’t improving with your usual care, if you have deep or painful spots, or if spots leave scars or marks that don’t fade. It’s also worth making an appointment if you’re unsure what the spots are or the breakouts are affecting your mood or confidence.',
      },
      {
        heading: 'When to seek urgent care',
        text: 'Get medical advice the same day if you suddenly develop a severe, painful breakout with open or crusted sores. Fever or joint pain with a sudden, severe breakout also needs same-day care.',
      },
      {
        heading: 'When to call emergency services',
        text: 'Call local emergency services right away if you have trouble breathing, feel faint, or develop throat tightness or swelling of your lips or tongue after using an acne treatment. These can be signs of a serious allergic reaction.',
      },
    ],
    sources: [
      { label: 'NHS · Acne (reviewed 22 September 2026)', url: 'https://www.nhs.uk/conditions/acne/' },
      { label: 'Canadian Dermatology Association · Acne', url: 'https://dermatology.ca/public-patients/diseases-conditions/skin-conditions/acne/' },
      { label: 'NICE · Acne vulgaris management (updated 3 August 2026)', url: 'https://www.nice.org.uk/guidance/ng198/resources/acne-vulgaris-managementpdf-66142088866501#page=8' },
      { label: 'Cleveland Clinic · Acne fulminans (medically reviewed, updated 9 March 2026)', url: 'https://my.clevelandclinic.org/health/diseases/acne-fulminans' },
      { label: 'FDA · Allergic reactions to topical acne products (2023 review)', url: 'https://www.accessdata.fda.gov/drugsatfda_docs/nda/2023/214510Orig1s000OtherR.pdf#page=15' },
    ],
  },
  {
    id: 'joint-muscle-aches',
    category: 'Symptoms',
    title: 'Joint and muscle aches',
    image: jointMuscleAchesImage,
    preview: [
      'Some people notice aching joints or muscles in the days before a period.',
      'Get urgent advice if a painful joint is hot and swollen.',
    ],
    publisher: 'NHS, MedlinePlus, Mayo Clinic and CDC',
    intro: 'Aches can be in a joint, like your knee or wrist, in the muscles around it, or in several places at once. Muscles can feel sore after exercise or heavy work. Illnesses like flu and some medicines can also cause muscle aches. Joint pain can come from an injury or a condition such as arthritis.',
    review: 'pending',
    sections: [
      {
        heading: 'How aches can relate to your period',
        text: 'Joint and muscle aches can be part of premenstrual syndrome (PMS). They may start in the days before your period and ease within a few days after bleeding begins. Your log may show whether that timing repeats across cycles. Timing alone can’t tell you what caused the pain or whether you have PMS. A blank day only means you didn’t log an ache.',
      },
      {
        heading: 'What to write down',
        text: 'Select Joint / muscle ache on days you feel it. In a daily note, jot down where it hurts, when it started and whether you noticed stiffness or swelling. If it changed how you walked, slept or did your usual activities, include that too. Record when your period starts, and mention any recent injury, unusual exercise or new medicine.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Talk to a clinician if aches keep coming back, get in the way of daily activities or disturb your sleep. Book a visit if muscle pain lasts more than a few days, if joint pain hasn’t improved after two weeks, or if your joints are stiff for more than 30 minutes after waking. Tell the clinician if the pain started after you began or changed a medicine.',
      },
      {
        heading: 'When to seek urgent care',
        text: 'Get urgent medical advice if a painful joint feels hot and swollen, or if joint pain comes with a fever, chills or feeling unwell. Get medical help right away if muscle pain is much worse than you’d expect after activity or comes with tea-coloured urine.',
      },
      {
        heading: 'When to get emergency help',
        text: 'Go to an emergency department if joint pain is severe after an injury, the joint looks out of place, or you can’t put weight on it. Call local emergency services if muscle pain comes with trouble breathing or swallowing, or if you suddenly can’t move part of your body.',
      },
    ],
    sources: [
      { label: 'NHS · Joint pain (reviewed 26 February 2026)', url: 'https://www.nhs.uk/symptoms/joint-pain/' },
      { label: 'MedlinePlus · Muscle aches (reviewed 1 April 2025)', url: 'https://medlineplus.gov/ency/article/003178.htm' },
      { label: 'Mayo Clinic · Premenstrual syndrome (25 February 2022)', url: 'https://www.mayoclinic.org/diseases-conditions/premenstrual-syndrome/symptoms-causes/syc-20376780?p=1' },
      { label: 'CDC · Signs and symptoms of rhabdomyolysis (reviewed 18 January 2024)', url: 'https://www.cdc.gov/niosh/rhabdo/signs-symptoms/index.html' },
    ],
  },
  {
    id: 'hot-flashes',
    category: 'Symptoms',
    title: 'Hot flashes',
    image: hotFlashesImage,
    preview: [
      'A hot flash is a sudden wave of heat that can last a few minutes.',
      'Hot flashes can start while you’re still having regular periods.',
    ],
    publisher: 'Mayo Clinic, Cleveland Clinic and NHS',
    intro: 'A hot flash is a sudden wave of warmth, often in your face, neck or chest. You might sweat, feel your heart race or feel chilly as it passes. A flash usually lasts a few minutes. If it happens at night, you might wake up sweating.',
    review: 'pending',
    sections: [
      {
        heading: 'Why hot flashes happen',
        text: 'Changing hormone levels are a common cause during perimenopause, the years leading up to menopause. In early perimenopause, some people notice flashes just before or during a period, even if their cycles are still regular. Some medicines, cancer treatments and thyroid problems can also cause hot flashes.',
      },
      {
        heading: 'What to write down',
        text: 'Log Hot flashes on days you notice them. In a daily note, jot down how often they happened, roughly how long they lasted and whether they woke you up. Note any changes in your periods or medicines. Your log can show whether episodes tend to cluster around your period. It can’t identify the cause or confirm perimenopause. A blank day only means you didn’t log a flash.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Talk to a clinician if hot flashes disrupt your sleep or day, or if a racing or pounding heartbeat keeps coming back. If you’re under 45 and your periods have become irregular or stopped, mention that when you book.',
      },
      {
        heading: 'When to call emergency services',
        text: 'Call local emergency services if a racing or pounding heartbeat won’t go away, or if it comes with chest pain, shortness of breath, feeling faint or passing out.',
      },
      {
        heading: 'When to seek urgent care',
        text: 'If you had a racing or pounding heartbeat with any of the symptoms above and they’ve all stopped, get urgent medical advice.',
      },
    ],
    sources: [
      { label: 'Mayo Clinic · Hot flashes (3 September 2026)', url: 'https://www.mayoclinic.org/diseases-conditions/hot-flashes/symptoms-causes/syc-20352790' },
      { label: 'Cleveland Clinic · Stages of menopause (5 April 2024)', url: 'https://health.clevelandclinic.org/menopause-stages' },
      { label: 'NHS · Early or premature menopause (reviewed 11 March 2025)', url: 'https://www.nhs.uk/conditions/early-or-premature-menopause/' },
      { label: 'NHS · Heart palpitations (reviewed 17 March 2026)', url: 'https://www.nhs.uk/symptoms/heart-palpitations/' },
    ],
  },
  {
    id: 'dizziness',
    category: 'Symptoms',
    title: 'Dizziness',
    image: dizzinessImage,
    preview: [
      'You might feel lightheaded, unsteady or as if the room is spinning.',
      'Heavy periods over time can lead to low iron and leave you feeling lightheaded.',
    ],
    publisher: 'NHS, Mayo Clinic and healthdirect',
    intro: 'Dizziness can feel like you’re about to pass out, like you’re losing your balance, or like you or the room are spinning. That spinning feeling is called vertigo. Dizziness can happen when you’re dehydrated, when your blood pressure drops as you stand up, or as a side effect of a medicine. Inner ear problems and migraine can also cause it.',
    review: 'pending',
    sections: [
      {
        heading: 'How dizziness can relate to your period',
        text: 'Heavy periods over time can lead to iron deficiency anaemia. That can leave you feeling lightheaded or unusually tired, including between periods. Your log can show whether dizzy spells tend to happen during or after bleeding. Timing alone can’t tell you what caused the dizziness or whether you have anaemia. A blank day could mean you didn’t log how you felt.',
      },
      {
        heading: 'What to write down',
        text: 'Log Dizziness on the days you feel it. In a daily note, describe what it felt like, when it started and how long it lasted. Note what you were doing, such as standing up or turning your head. If you were bleeding, record how heavy it was. Jot down anything else you noticed, such as a headache or ringing in your ears, and any recent medicine changes.',
      },
      {
        heading: 'When to book an appointment',
        text: 'Book an appointment if dizziness keeps coming back, lingers or disrupts your day. Mention if your periods are often heavy or you’ve been unusually tired. A clinician may suggest a blood test to check for anaemia.',
      },
      {
        heading: 'When to call emergency services',
        text: 'Call local emergency services if dizziness comes with chest pain, trouble breathing, fainting, a sudden severe headache, sudden weakness on one side or trouble speaking. Call if you’re bleeding heavily and feel like you might pass out. If you’re pregnant or could be, call if you’re dizzy and have vaginal bleeding or sudden, severe pain low in your belly.',
      },
      {
        heading: 'When to seek urgent care',
        text: 'If none of the emergency signs above apply, get urgent medical help if you feel dizzy while bleeding much more heavily than usual. If you might be pregnant, seek urgent advice for spotting or pain low on one side of your belly, even if you haven’t had a positive pregnancy test.',
      },
    ],
    sources: [
      { label: 'NHS · Dizziness (reviewed 21 April 2023)', url: 'https://www.nhs.uk/symptoms/dizziness/' },
      { label: 'Mayo Clinic · Dizziness (2 November 2024)', url: 'https://www.mayoclinic.org/diseases-conditions/dizziness/symptoms-causes/syc-20371787' },
      { label: 'NHS · Iron deficiency anaemia (reviewed 26 January 2024)', url: 'https://www.nhs.uk/conditions/iron-deficiency-anaemia/' },
      { label: 'healthdirect · Vaginal bleeding (reviewed July 2026)', url: 'https://www.healthdirect.gov.au/conditions/female-health/vaginal-bleeding' },
      { label: 'NHS · Vaginal bleeding in pregnancy (reviewed 17 February 2026)', url: 'https://www.nhs.uk/pregnancy/common-symptoms/vaginal-bleeding/' },
      { label: 'NHS · Ectopic pregnancy symptoms (reviewed 23 August 2022)', url: 'https://www.nhs.uk/conditions/ectopic-pregnancy/symptoms/' },
    ],
  },
  {
    id: 'contraception',
    category: 'Contraception',
    title: 'Birth control options',
    image: contraceptionImage,
    preview: [
      'Pills are taken daily. Patches and rings have replacement schedules.',
      'IUDs and implants can work for years.',
      'Condoms can help protect against sexually transmitted infections.',
    ],
    publisher: 'CDC',
    intro: 'Some methods of birth control need attention every day or every time you have sex. Others work for years after a clinician puts them in place. Think about what you can use consistently and what you can get where you live.',
    sections: [
      {
        heading: 'Methods you use on a schedule',
        text: 'Birth control pills are taken daily. Patches and vaginal rings have replacement schedules, and injections need to be repeated. If you’re considering one of these, ask how often you’ll need a refill or appointment and what to do if you miss a dose or change a patch late.',
      },
      {
        heading: 'Methods that last for years',
        text: 'A clinician places an intrauterine device (IUD) in the uterus or an implant under the skin of the upper arm. Some IUDs release a hormone. Copper IUDs are hormone-free. How long each method lasts depends on the product. Ask how you would get it removed if you wanted to stop using it.',
      },
      {
        heading: 'Condoms and emergency contraception',
        text: 'Condoms can lower the risk of sexually transmitted infections and can be used alongside another method. If a condom breaks or you have sex without contraception, ask a pharmacist or clinic about emergency contraception as soon as possible. The options depend in part on how much time has passed.',
      },
    ],
    sources: [{ label: 'CDC · Contraception and birth control methods', url: 'https://www.cdc.gov/contraception/about/' }],
  },
  {
    id: 'finding-care',
    category: 'Finding care',
    title: 'Finding reproductive health care',
    image: findingCareImage,
    preview: [
      'A primary care clinic is one place to ask about changes in your periods.',
      'Sexual health clinics may offer contraception and testing.',
      'Check what services the clinic offers before you book.',
    ],
    publisher: 'NHS',
    intro: 'A primary care clinic is one place to ask about changes in your periods. For contraception, pregnancy testing, or sexually transmitted infection testing, a sexual health clinic may be a better fit. What a clinic offers depends on where you live.',
    sections: [
      {
        heading: 'Check before you book',
        text: 'Look for a clinic through your local health service. If the listing is unclear, call and ask whether the clinic offers the service you need, whether you need a referral or appointment, and what the visit might cost. If privacy matters to you, ask how the clinic sends reminders or test results.',
      },
      {
        heading: 'Write down what you want to ask',
        text: 'Start with the thing you most want help with. If you’re going because of a change in your periods, it helps to give a concrete example, such as when the change started or how it’s affecting your day. You can ask what will happen at the visit and whether someone you trust can come with you.',
      },
      {
        heading: 'Finding a clinic in England',
        text: 'Use the NHS clinic finder below to look up sexual health services near you. If you’re elsewhere, check the directory for your own health service.',
      },
    ],
    sources: [{ label: 'NHS · Find a sexual health clinic (England)', url: 'https://www.nhs.uk/service-search/sexual-health/find-a-sexual-health-clinic' }],
  },
]

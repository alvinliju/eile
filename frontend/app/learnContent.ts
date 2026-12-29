import cycleImage from './assets/learn/cycle.webp'
import periodPainImage from './assets/learn/period-pain.webp'
import headachesImage from './assets/learn/headaches.webp'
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
  review?: { by: string; on: string }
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

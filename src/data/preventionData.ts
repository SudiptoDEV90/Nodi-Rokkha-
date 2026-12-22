export type ContentLang = 'en' | 'bn';

export interface MeasureItem {
  title: string;
  detail: string;
}

export interface MeasureGroup {
  id: 'structural' | 'natural' | 'preparedness';
  title: string;
  subtitle: string;
  items: MeasureItem[];
}

export interface PreventionCopy {
  eyebrow: string;
  heading: string;
  intro: string;
  closingNote: string;
  groups: MeasureGroup[];
  form: {
    title: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    locationLabel: string;
    locationPlaceholder: string;
    ideaLabel: string;
    ideaPlaceholder: string;
    submitLabel: string;
    submittingLabel: string;
    privacyNote: string;
    successMessage: string;
    errorShort: string;
    errorGeneric: string;
  };
}

// Edit English and Bangla text keys here in one place.
export const PREVENTION_COPY: Record<ContentLang, PreventionCopy> = {
  en: {
    eyebrow: 'Practical Erosion Guidance · Jamuna & Gaibandha',
    heading: 'Prevention & Solutions',
    intro:
      'Large rivers like the Jamuna cannot be fully stopped by individuals. Riverbank erosion can mostly be slowed, reduced, or prepared for. No single step stops erosion completely—combining engineered protection, local care, and early family action saves the most lives and property.',
    closingNote:
      'Not sure what applies to your area? Contact your local upazila or water development office.',
    groups: [
      {
        id: 'structural',
        title: 'Structural measures (government and engineers)',
        subtitle: 'Engineered works planned and funded by water authorities and specialists.',
        items: [
          {
            title: 'Geobag or sandbag revetments',
            detail: 'Sand-filled bags placed along the bank slope to slow underwater scouring.',
          },
          {
            title: 'Concrete block or riprap bank protection',
            detail: 'Heavy interlocking blocks or stone layers placed at high-current bends.',
          },
          {
            title: 'Spurs or groynes to redirect the current',
            detail: 'Built outward from the bank to push fast-moving water away from vulnerable areas.',
          },
          {
            title: 'Set-back embankments',
            detail: 'Flood defenses built further inland so shifting channels do not break them immediately.',
          },
        ],
      },
      {
        id: 'natural',
        title: 'Natural and community measures',
        subtitle: 'Low-cost local actions that help hold riverbank soil together.',
        items: [
          {
            title: 'Plant vetiver grass, bamboo, and deep-rooted trees',
            detail: 'Strong roots bind topsoil on slopes and reduce rain and wave washout.',
          },
          {
            title: 'No sand or soil digging near the bank',
            detail: 'Removing earth weakens the slope and makes sudden collapse much more likely.',
          },
          {
            title: 'Avoid heavy construction at the riverbank edge',
            detail: 'Keep heavy brick structures, roads, and storage sheds back from active edges.',
          },
          {
            title: 'Community bank-watch groups',
            detail: 'Neighbors check cracks, falling soil, and rising currents together during monsoon.',
          },
        ],
      },
      {
        id: 'preparedness',
        title: 'Preparedness for families',
        subtitle: 'Simple steps every household can take before monsoon peak water arrives.',
        items: [
          {
            title: 'Sign up for erosion alerts',
            detail: 'Register a basic phone number so warnings reach you early in Bangla SMS.',
          },
          {
            title: 'Keep documents ready and know the evacuation route',
            detail: 'Store NID cards, land papers, and cash in a waterproof bag and identify high ground.',
          },
          {
            title: 'Move livestock and belongings early',
            detail: 'When a warning is issued, relocate cattle, food grain, and essentials before paths flood.',
          },
          {
            title: 'Report new cracks or bank collapse',
            detail: 'Inform local authorities or submit a photo report so teams can inspect quickly.',
          },
        ],
      },
    ],
    form: {
      title: 'Share Your Idea',
      subtitle:
        'Know a local technique, safe route, or community practice that helps near the Jamuna? Share it for admin review.',
      nameLabel: 'Your Name (Optional)',
      namePlaceholder: 'e.g. Md. Rafiqul Islam',
      locationLabel: 'Location or Village (Optional)',
      locationPlaceholder: 'e.g. Kamarjani, Gaibandha',
      ideaLabel: 'Your Suggestion or Idea',
      ideaPlaceholder:
        'Describe a practical way your community reduces erosion risk, protects homes, or prepares for warnings (20–1000 characters)...',
      submitLabel: 'Submit Suggestion',
      submittingLabel: 'Sending...',
      privacyNote:
        'Submissions are kept private until reviewed and approved by an administrator. Please avoid posting private phone numbers or NID numbers here.',
      successMessage:
        'Thank you! Your suggestion has been received and saved for admin review. It will not appear publicly unless approved.',
      errorShort: 'Please write at least 20 characters describing your idea (maximum 1000).',
      errorGeneric: 'Could not submit your idea right now. Please check your text and try again.',
    },
  },
  bn: {
    eyebrow: 'ব্যবহারিক ভাঙন প্রতিরোধ নির্দেশিকা · যমুনা ও গাইবান্ধা',
    heading: 'প্রতিরোধ ও সমাধান',
    intro:
      'যমুনার মতো বড় নদীর ভাঙন একা কোনো ব্যক্তির পক্ষে পুরোপুরি থামানো সম্ভব নয়। ভাঙন বেশিরভাগ ক্ষেত্রে ধীর করা, ক্ষয় কমানো বা আগেভাগে প্রস্তুতি নিয়ে সামলানো যায়। কোনো একটি পদ্ধতিই ভাঙন সম্পূর্ণ থামাতে পারে না—প্রকৌশল সুরক্ষা, স্থানীয় যত্ন ও পরিবারের আগাম প্রস্তুতি একসাথে নিলে জীবন ও সম্পদ সবচেয়ে বেশি রক্ষা পায়।',
    closingNote:
      'আপনার এলাকার জন্য কোন ব্যবস্থা উপযুক্ত বুঝতে পারছেন না? আপনার স্থানীয় উপজেলা বা পানি উন্নয়ন বোর্ডের অফিসে যোগাযোগ করুন।',
    groups: [
      {
        id: 'structural',
        title: 'অবকাঠামোগত ব্যবস্থা (সরকার ও প্রকৌশলী)',
        subtitle: 'পানি উন্নয়ন কর্তৃপক্ষ ও বিশেষজ্ঞদের পরিকল্পনায় নির্মিত প্রতিরক্ষা কাজ।',
        items: [
          {
            title: 'জিওব্যাগ বা বালুর বস্তার রিভেটমেন্ট',
            detail: 'নদীর ঢালে বালুভর্তি বস্তা ফেলে তলদেশের ক্ষয় ও ভাঙনের গতি কমানো হয়।',
          },
          {
            title: 'কংক্রিট ব্লক বা রিপরাপ পাড় সুরক্ষা',
            detail: 'তীব্র স্রোতের বাঁকে ভারী ব্লক বা পাথরের স্তর বসিয়ে পাড় শক্ত করা হয়।',
          },
          {
            title: 'স্রোত ঘোরাতে স্পার বা গ্রোয়েন',
            detail: 'নদীর তীর থেকে বের করে তৈরি করা হয় যাতে প্রবল স্রোত দুর্বল পাড় থেকে দূরে সরে যায়।',
          },
          {
            title: 'পিছিয়ে দেওয়া বন্যা নিয়ন্ত্রণ বাঁধ (সেট-ব্যাক)',
            detail: 'নদীর গতিপথ বদলালেও দ্রুত ভেঙে না যাওয়ার জন্য বাঁধ কিছুটা ভেতরে নির্মাণ করা হয়।',
          },
        ],
      },
      {
        id: 'natural',
        title: 'প্রাকৃতিক ও কমিউনিটি ব্যবস্থা',
        subtitle: 'নদীর পাড়ের মাটি ধরে রাখতে স্থানীয়ভাবে কম খরচের উদ্যোগ।',
        items: [
          {
            title: 'বিন্না ঘাস (ভেটিভার), বাঁশ ও গভীর শিকড়যুক্ত গাছ রোপণ',
            detail: 'মজবুত শিকড় পাড়ের মাটি ধরে রাখে এবং বৃষ্টি ও ঢেউয়ের ক্ষয় কমায়।',
          },
          {
            title: 'পাড়ের কাছে বালু বা মাটি কাটা বন্ধ রাখা',
            detail: 'মাটি বা বালু তুললে পাড় দুর্বল হয়ে পড়ে এবং হঠাৎ ধসের ঝুঁকি বেড়ে যায়।',
          },
          {
            title: 'নদীর কিনারায় ভারী নির্মাণ এড়িয়ে চলা',
            detail: 'ভাঙনপ্রবণ কিনারা থেকে পাকা ভবন, ভারী স্থাপনা ও গুদাম দূরে রাখুন।',
          },
          {
            title: 'এলাকাভিত্তিক নদী-নজরদারি দল',
            detail: 'বর্ষায় প্রতিবেশীরা মিলে নতুন ফাটল, মাটি ধস ও স্রোতের গতি পর্যবেক্ষণ করুন।',
          },
        ],
      },
      {
        id: 'preparedness',
        title: 'পরিবারের প্রস্তুতি',
        subtitle: 'বর্ষার সর্বোচ্চ পানির আগেই প্রতিটি পরিবার যা করতে পারে।',
        items: [
          {
            title: 'ভাঙনের সতর্কবার্তায় নিবন্ধন করুন',
            detail: 'সাধারণ মোবাইল নম্বর নিবন্ধন করে রাখুন যাতে বাংলা এসএমএসে আগেভাগে সতর্কতা পান।',
          },
          {
            title: 'জরুরি কাগজপত্র প্রস্তুত রাখুন ও আশ্রয়ের পথ জানুন',
            detail: 'এনআইডি, জমির দলিল ও টাকা পানিরোধী ব্যাগে রাখুন এবং উঁচু জায়গার পথ আগে থেকেই চিনে রাখুন।',
          },
          {
            title: 'সতর্কতা পেলেই গবাদিপশু ও মালামাল সরান',
            detail: 'রাস্তাঘাট তলিয়ে যাওয়ার আগেই গরু-ছাগল, খাদ্যশস্য ও জরুরি জিনিস নিরাপদ স্থানে নিয়ে যান।',
          },
          {
            title: 'নতুন ফাটল বা পাড় ধস জানালে দ্রুত ব্যবস্থা নেওয়া সহজ হয়',
            detail: 'স্থানীয় কর্তৃপক্ষকে জানান অথবা ছবি সহ রিপোর্ট পাঠান।',
          },
        ],
      },
    ],
    form: {
      title: 'আপনার পরামর্শ জানান',
      subtitle:
        'যমুনার তীরে ভাঙন কমাতে বা পরিবারকে নিরাপদ রাখতে আপনার কোনো কার্যকর অভিজ্ঞতা বা ধারণা আছে? অ্যাডমিন পর্যালোচনার জন্য লিখুন।',
      nameLabel: 'আপনার নাম (ঐচ্ছিক)',
      namePlaceholder: 'যেমন: মো. রফিকুল ইসলাম',
      locationLabel: 'এলাকা বা গ্রাম (ঐচ্ছিক)',
      locationPlaceholder: 'যেমন: কামারজানি, গাইবান্ধা',
      ideaLabel: 'আপনার পরামর্শ বা ধারণা',
      ideaPlaceholder:
        'ভাঙন ঝুঁকি কমাতে, ঘরবাড়ি রক্ষা করতে বা সতর্কতায় প্রস্তুত থাকতে আপনার এলাকার বাস্তব কোনো উপায় লিখুন (২০–১০০০ অক্ষর)...',
      submitLabel: 'পরামর্শ পাঠান',
      submittingLabel: 'পাঠানো হচ্ছে...',
      privacyNote:
        'অ্যাডমিন অনুমোদনের আগ পর্যন্ত আপনার পরামর্শ ব্যক্তিগত থাকবে। অনুগ্রহ করে এখানে ব্যক্তিগত ফোন নম্বর বা এনআইডি নম্বর লিখবেন না।',
      successMessage:
        'ধন্যবাদ! আপনার পরামর্শটি অ্যাডমিন পর্যালোচনার জন্য সংরক্ষিত হয়েছে। অনুমোদিত না হওয়া পর্যন্ত এটি প্রকাশ্যে দেখানো হবে না।',
      errorShort: 'অনুগ্রহ করে কমপক্ষে ২০ অক্ষরে আপনার পরামর্শ লিখুন (সর্বোচ্চ ১০০০ অক্ষর)।',
      errorGeneric: 'এই মুহূর্তে পরামর্শ পাঠানো যায়নি। লেখাটি পরীক্ষা করে আবার চেষ্টা করুন।',
    },
  },
};

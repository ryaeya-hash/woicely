import type { VoiceLangCode } from "../voice";

export type NestaUiLang = "en" | "kn" | "hi" | "mr";

export interface NestaStrings {
  audienceTag: string;
  tagline: string;
  personalGreeting: (firstName: string | null) => string;
  agentGreeting: string;
  hearIt: string;
  suggestions: [string, string, string];
  languageLabel: string;
  sosButton: string;
  sosSubtitle: string;
  sosCountdown: (seconds: number) => string;
  sosSendNow: string;
  sosCancel: string;
  sosSentFallback: string;
  enableAlerts: string;
  alertsCount: (count: number) => string;
  keepScreenAwakeOn: string;
  keepScreenAwakeOff: string;
  keepScreenAwakeHint: string;
  defaultStartupOn: string;
  defaultStartupOff: string;
  defaultStartupHint: string;
  checkinBannerTag: (caregiverName: string, time: string) => string;
  checkinQuestion: (label: string) => string;
  checkinSpokenCall: (firstName: string, caregiverName: string, label: string) => string;
  iamGood: string;
  needHelp: string;
  goodSpokenAck: string;
  helpSpokenAck: string;
  notificationsTitle: string;
  markAllRead: string;
}

export const NESTA_COPY: Record<NestaUiLang, NestaStrings> = {
  en: {
    audienceTag: "Mostly for Elders",
    tagline:
      "Nesta is your family & elderly care companion for automatic check-ins, caregiver-set reminders, alerts, and SOS.",
    personalGreeting: (firstName) =>
      firstName ? `Hi ${firstName}, how are you?` : "Hi there, how are you?",
    agentGreeting:
      "I'm Nesta, your family care companion. How are you feeling right now?",
    hearIt: "Hear it",
    suggestions: [
      "What reminders did family set for me?",
      "Connect my caregiver via Gmail",
      "Review my check-in history",
    ],
    languageLabel: "Choose Language",
    sosButton: "SOS EMERGENCY — Alert Family Now",
    sosSubtitle: "Tap once and confirm to send an urgent help alert to your caregiver",
    sosCountdown: (seconds) => `Sending urgent SOS alert to your caregiver in ${seconds}s...`,
    sosSendNow: "Send SOS Now",
    sosCancel: "Cancel",
    sosSentFallback: "Could not send alert right now. Please call your family directly.",
    enableAlerts: "Turn On Alerts",
    alertsCount: (count) => `${count} Alert${count > 1 ? "s" : ""}`,
    keepScreenAwakeOn: "Screen Stay-Awake: ON",
    keepScreenAwakeOff: "Screen Stay-Awake: OFF",
    keepScreenAwakeHint:
      "Keep this page open so Nesta can call out automatically at caregiver check-in times.",
    defaultStartupOn: "Default App: Nesta opens first",
    defaultStartupOff: "Make Nesta my Default Startup Screen",
    defaultStartupHint:
      "When turned ON, opening Woicly takes you straight to Nesta automatically.",
    checkinBannerTag: (caregiverName, time) =>
      `Scheduled Check-in · Set by ${caregiverName} (${time})`,
    checkinQuestion: (label) => `${label} — How are you feeling right now?`,
    checkinSpokenCall: (firstName, caregiverName, label) =>
      `Hi ${firstName}, Nesta calling for ${caregiverName}'s check-in: ${label}. How are you feeling? Please tap I am Doing Good or I Need Help.`,
    iamGood: "I am Doing Good",
    needHelp: "I Need Help",
    goodSpokenAck: "Glad you are doing well. I have notified your caregiver.",
    helpSpokenAck: "I have sent an urgent alert to your caregiver right away.",
    notificationsTitle: "Care Notifications",
    markAllRead: "Mark all read",
  },
  hi: {
    audienceTag: "मुख्य रूप से बुजुर्गों के लिए",
    tagline:
      "नेस्टा आपके परिवार और बुजुर्गों की देखभाल का साथी है — समय पर हालचाल पूछने, दवाइयों की याद दिलाने, सूचना देने और एसओएस मदद के लिए।",
    personalGreeting: (firstName) =>
      firstName ? `नमस्ते ${firstName}, आप कैसे हैं?` : "नमस्ते, आप कैसे हैं?",
    agentGreeting:
      "मैं नेस्टा हूँ, आपके परिवार की देखभाल करने वाली साथी। आप अभी कैसा महसूस कर रहे हैं?",
    hearIt: "सुनें",
    suggestions: [
      "आज मेरी कौन-सी दवाइयाँ या काम बाकी हैं?",
      "जीमेल से परिवार के सदस्य को जोड़ें",
      "मेरा पिछला हालचाल रिकॉर्ड दिखाएँ",
    ],
    languageLabel: "भाषा चुनें",
    sosButton: "आपातकालीन मदद (SOS) — परिवार को तुरंत बुलाएँ",
    sosSubtitle: "परिवार को तुरंत आपातकालीन संदेश भेजने के लिए दबाएँ",
    sosCountdown: (seconds) =>
      `${seconds} सेकंड में परिवार को आपातकालीन संदेश भेजा जा रहा है...`,
    sosSendNow: "अभी भेजें",
    sosCancel: "रद्द करें",
    sosSentFallback: "अभी संदेश नहीं जा सका। कृपया सीधे अपने परिवार को फ़ोन करें।",
    enableAlerts: "सूचनाएँ चालू करें",
    alertsCount: (count) => `${count} सूचना`,
    keepScreenAwakeOn: "स्क्रीन चालू रखें: चालू",
    keepScreenAwakeOff: "स्क्रीन चालू रखना: बंद",
    keepScreenAwakeHint:
      "कृपया यह पेज खुला रखें ताकि तय समय पर नेस्टा खुद आपका हालचाल पूछ सके।",
    defaultStartupOn: "डिफ़ॉल्ट ऐप: हमेशा नेस्टा खुलेगा",
    defaultStartupOff: "ऐप खोलते ही हमेशा नेस्टा खोलें",
    defaultStartupHint:
      "इसे चालू करने पर जब भी आप ऐप खोलेंगे, तो सबसे पहले नेस्टा ही खुलेगा।",
    checkinBannerTag: (caregiverName, time) =>
      `नियमित जांच · ${caregiverName} द्वारा तय समय (${time})`,
    checkinQuestion: (label) => `${label} — आप अभी कैसा महसूस कर रहे हैं?`,
    checkinSpokenCall: (firstName, caregiverName, label) =>
      `नमस्ते ${firstName}, ${caregiverName} की ओर से नेस्टा बोल रही है: ${label}। आप अभी कैसा महसूस कर रहे हैं? कृपया मैं बिल्कुल ठीक हूँ या मुझे मदद चाहिए दबाएँ।`,
    iamGood: "मैं बिल्कुल ठीक हूँ",
    needHelp: "मुझे मदद चाहिए",
    goodSpokenAck: "यह सुनकर अच्छा लगा कि आप ठीक हैं। मैंने परिवार को बता दिया है।",
    helpSpokenAck: "मैंने अभी आपके परिवार को मदद के लिए संदेश भेज दिया है।",
    notificationsTitle: "परिवार की सूचनाएँ",
    markAllRead: "सभी पढ़ी गई मानें",
  },
  mr: {
    audienceTag: "मुख्यतः ज्येष्ठांसाठी",
    tagline:
      "नेस्टा हा तुमच्या कुटुंबाच्या आणि ज्येष्ठांच्या काळजीसाठीचा सोबती आहे — वेळेवर विचारपूस, औषधांची आठवण, निरोप आणि तात्काळ एसओएस मदतीसाठी.",
    personalGreeting: (firstName) =>
      firstName ? `नमस्कार ${firstName}, तुम्ही कसे आहात?` : "नमस्कार, तुम्ही कसे आहात?",
    agentGreeting:
      "मी नेस्टा आहे, तुमच्या कुटुंबाची काळजी घेणारी सोबती. तुम्हाला आत्ता कसे वाटत आहे?",
    hearIt: "ऐका",
    suggestions: [
      "आज माझ्यासाठी कोणती आठवण ठेवली आहे?",
      "जीमेलद्वारे कुटुंबातील सदस्याला जोडा",
      "माझी मागील विचारपूस दाखवा",
    ],
    languageLabel: "भाषा निवडा",
    sosButton: "तात्काळ मदत (SOS) — कुटुंबाला आत्ताच कळवा",
    sosSubtitle: "कुटुंबाला तातडीचा निरोप पाठवण्यासाठी एकदा दाबा",
    sosCountdown: (seconds) =>
      `${seconds} सेकंदात कुटुंबाला तातडीचा निरोप पाठवला जात आहे...`,
    sosSendNow: "आता पाठवा",
    sosCancel: "रद्द करा",
    sosSentFallback: "निरोप पाठवता आला नाही. कृपया थेट कुटुंबाला फोन करा.",
    enableAlerts: "सूचना सुरू करा",
    alertsCount: (count) => `${count} निरोप`,
    keepScreenAwakeOn: "स्क्रीन सुरू ठेवा: चालू",
    keepScreenAwakeOff: "स्क्रीन सुरू ठेवणे: बंद",
    keepScreenAwakeHint:
      "वेळेवर नेस्टा स्वतः तुमची विचारपूस करू शकेल म्हणून हे पान उघडे ठेवा.",
    defaultStartupOn: "डिफॉल्ट ॲप: नेहमी नेस्टा उघडेल",
    defaultStartupOff: "ॲप उघडताच नेहमी नेस्टा उघडा",
    defaultStartupHint:
      "हे सुरू केल्यावर तुम्ही जेव्हा केव्हा ॲप उघडाल तेव्हा थेट नेस्टा उघडेल.",
    checkinBannerTag: (caregiverName, time) =>
      `नियमित विचारपूस · ${caregiverName} यांनी ठरवलेली वेळ (${time})`,
    checkinQuestion: (label) => `${label} — तुम्हाला आत्ता कसे वाटत आहे?`,
    checkinSpokenCall: (firstName, caregiverName, label) =>
      `नमस्कार ${firstName}, ${caregiverName} यांच्याकडून नेस्टा बोलत आहे: ${label}. तुम्हाला आत्ता कसे वाटत आहे? कृपया मी अगदी ठीक आहे किंवा मला मदतीची गरज आहे दाबा.`,
    iamGood: "मी अगदी ठीक आहे",
    needHelp: "मला मदतीची गरज आहे",
    goodSpokenAck: "तुम्ही ठीक आहात हे ऐकून आनंद झाला. मी कुटुंबाला कळवले आहे.",
    helpSpokenAck: "मी ताबडतोब तुमच्या कुटुंबाला मदतीचा निरोप पाठवला आहे.",
    notificationsTitle: "काळजी निरोप",
    markAllRead: "सर्व वाचले म्हणून चिन्हांकित करा",
  },
  kn: {
    audienceTag: "ಮುಖ್ಯವಾಗಿ ಹಿರಿಯರಿಗಾಗಿ",
    tagline:
      "ನೆಸ್ಟಾ ನಿಮ್ಮ ಕುಟುಂಬ ಮತ್ತು ಹಿರಿಯರ ಆರೈಕೆ ಸಂಗಾತಿ — ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ವಿಚಾರಣೆ, ಔಷಧಿ ನೆನಪುಗಳು, ಸೂಚನೆಗಳು ಮತ್ತು ತಕ್ಷಣದ ಎಸ್‌ಒಎಸ್ ಸಹಾಯಕ್ಕಾಗಿ.",
    personalGreeting: (firstName) =>
      firstName ? `ನಮಸ್ಕಾರ ${firstName}, ಹೇಗಿದ್ದೀರಿ?` : "ನಮಸ್ಕಾರ, ಹೇಗಿದ್ದೀರಿ?",
    agentGreeting:
      "ನಾನು ನೆಸ್ಟಾ, ನಿಮ್ಮ ಕುಟುಂಬದ ಆರೈಕೆ ಸಂಗಾತಿ. ಈಗ ನಿಮಗೆ ಹೇಗೆ ಅನಿಸುತ್ತಿದೆ?",
    hearIt: "ಕೇಳಿ",
    suggestions: [
      "ಇಂದು ನನಗಾಗಿ ಯಾವ ನೆನಪುಗಳು ಇವೆ?",
      "ಜಿಮೇಲ್ ಮೂಲಕ ಕುಟುಂಬದವರನ್ನು ಸೇರಿಸಿ",
      "ನನ್ನ ಹಿಂದಿನ ಆರೋಗ್ಯ ವಿಚಾರಣೆಯನ್ನು ತೋರಿಸಿ",
    ],
    languageLabel: "ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ",
    sosButton: "ತುರ್ತು ಸಹಾಯ (SOS) — ಕುಟುಂಬಕ್ಕೆ ತಕ್ಷಣ ತಿಳಿಸಿ",
    sosSubtitle: "ಕುಟುಂಬಕ್ಕೆ ತುರ್ತು ಸಂದೇಶ ಕಳುಹಿಸಲು ಒಮ್ಮೆ ಒತ್ತಿರಿ",
    sosCountdown: (seconds) =>
      `${seconds} ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಕುಟುಂಬಕ್ಕೆ ತುರ್ತು ಸಂದೇಶ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...`,
    sosSendNow: "ಈಗಲೇ ಕಳುಹಿಸಿ",
    sosCancel: "ರದ್ದುಮಾಡಿ",
    sosSentFallback: "ಸಂದೇಶ ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನೇರವಾಗಿ ಕುಟುಂಬಕ್ಕೆ ಕರೆ ಮಾಡಿ.",
    enableAlerts: "ಸೂಚನೆಗಳನ್ನು ಆನ್ ಮಾಡಿ",
    alertsCount: (count) => `${count} ಸೂಚನೆ`,
    keepScreenAwakeOn: "ಪರದೆ ಎಚ್ಚರವಾಗಿರಲಿ: ಆನ್",
    keepScreenAwakeOff: "ಪರದೆ ಎಚ್ಚರ: ಆಫ್",
    keepScreenAwakeHint:
      "ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ನೆಸ್ಟಾ ನಿಮ್ಮನ್ನು ವಿಚಾರಿಸಲು ದಯವಿಟ್ಟು ಈ ಪುಟವನ್ನು ತೆರೆದಿಡಿ.",
    defaultStartupOn: "ಡೀಫಾಲ್ಟ್ ಆ್ಯಪ್: ಯಾವಾಗಲೂ ನೆಸ್ಟಾ ತೆರೆಯುತ್ತದೆ",
    defaultStartupOff: "ಆ್ಯಪ್ ತೆರೆದಾಗ ಯಾವಾಗಲೂ ನೆಸ್ಟಾ ತೆರೆಯಿರಿ",
    defaultStartupHint:
      "ಇದನ್ನು ಆನ್ ಮಾಡಿದರೆ ನೀವು ಆ್ಯಪ್ ತೆರೆದಾಗ ನೇರವಾಗಿ ನೆಸ್ಟಾ ತೆರೆಯುತ್ತದೆ.",
    checkinBannerTag: (caregiverName, time) =>
      `ನಿಗದಿತ ವಿಚಾರಣೆ · ${caregiverName} ನಿಗದಿಪಡಿಸಿದ ಸಮಯ (${time})`,
    checkinQuestion: (label) => `${label} — ಈಗ ನಿಮಗೆ ಹೇಗೆ ಅನಿಸುತ್ತಿದೆ?`,
    checkinSpokenCall: (firstName, caregiverName, label) =>
      `ನಮಸ್ಕಾರ ${firstName}, ${caregiverName} ಪರವಾಗಿ ನೆಸ್ಟಾ ಮಾತನಾಡುತ್ತಿದೆ: ${label}. ನಿಮಗೆ ಹೇಗಿದೆ? ದಯವಿಟ್ಟು ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ ಅಥವಾ ನನಗೆ ಸಹಾಯ ಬೇಕು ಒತ್ತಿರಿ.`,
    iamGood: "ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ",
    needHelp: "ನನಗೆ ಸಹಾಯ ಬೇಕು",
    goodSpokenAck: "ನೀವು ಚೆನ್ನಾಗಿದ್ದೀರಿ ಎಂದು ಕೇಳಿ ಸಂತೋಷವಾಯಿತು. ಕುಟುಂಬಕ್ಕೆ ತಿಳಿಸಿದ್ದೇನೆ.",
    helpSpokenAck: "ನಾನು ತಕ್ಷಣವೇ ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ ಸಹಾಯದ ಸಂದೇಶ ಕಳುಹಿಸಿದ್ದೇನೆ.",
    notificationsTitle: "ಆರೈಕೆ ಸೂಚನೆಗಳು",
    markAllRead: "ಎಲ್ಲಾ ಓದಿದ್ದೇವೆ ಎಂದು ಗುರುತಿಸಿ",
  },
};

export function resolveNestaLang(lang: VoiceLangCode | string): NestaUiLang {
  if (lang === "kn") {
    return "kn";
  }
  if (lang === "hi") {
    return "hi";
  }
  if (lang === "mr") {
    return "mr";
  }
  return "en";
}

export function getNestaCopy(lang: VoiceLangCode | string): NestaStrings {
  return NESTA_COPY[resolveNestaLang(lang)];
}

/** Play a soft, friendly two-tone bell chime when a caregiver check-in arrives. */
export function playGentleCheckInChime(): void {
  try {
    if (typeof window === "undefined") {
      return;
    }
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = win.AudioContext || win.webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [523.25, 659.25];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.18);
      gain.gain.setValueAtTime(0.001, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.18 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.48);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => { });
    }, 1200);
  } catch {
    // Audio playback blocked prior to gesture is safely ignored.
  }
}

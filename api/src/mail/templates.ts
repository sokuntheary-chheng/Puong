/**
 * Every email the application sends, in every language it speaks.
 *
 * One file on purpose: the wording of a security email is something to read
 * side by side, and a Khmer message that drifts from its English original is
 * a message that says something different to a member of the family.
 *
 * Each function takes a locale and the facts, and returns the subject and
 * the body. A locale that is missing or unknown is English.
 *
 * The Khmer was written by an AI and has not yet been read by a native
 * speaker — see `docs/khmer.md`.
 */
export const LOCALES = ['en', 'km'] as const;
export type Locale = (typeof LOCALES)[number];

export function pickLocale(value: string | null | undefined): Locale {
  return value === 'km' ? 'km' : 'en';
}

export interface Message {
  subject: string;
  text: string;
}

const ROLE_KM: Record<string, string> = {
  owner: 'ម្ចាស់',
  contributor: 'អ្នកចូលរួមបន្ថែម',
  viewer: 'អ្នកមើល',
};

export function verifyEmail(
  locale: Locale,
  v: { name: string; link: string },
): Message {
  if (locale === 'km') {
    return {
      subject: 'បញ្ជាក់អ៊ីមែលរបស់អ្នកសម្រាប់ Puong',
      text:
        `សួស្ដី ${v.name},\n\n` +
        `សូមបញ្ជាក់អាសយដ្ឋានអ៊ីមែលនេះសម្រាប់គណនី Puong របស់អ្នក។ តំណនេះប្រើបានរយៈពេល ២៤ ម៉ោង៖\n\n` +
        `${v.link}\n\n` +
        `ប្រសិនបើអ្នកមិនបានបង្កើតគណនីទេ សូមមិនអើពើសារនេះ។`,
    };
  }
  return {
    subject: 'Confirm your email for Puong',
    text:
      `Hi ${v.name},\n\n` +
      `Please confirm this email address for your Puong account. The link works for 24 hours:\n\n` +
      `${v.link}\n\n` +
      `If you did not create an account, you can ignore this message.`,
  };
}

export function resetPassword(
  locale: Locale,
  v: { name: string; link: string },
): Message {
  if (locale === 'km') {
    return {
      subject: 'កំណត់ពាក្យសម្ងាត់ Puong របស់អ្នកឡើងវិញ',
      text:
        `សួស្ដី ${v.name},\n\n` +
        `មានអ្នកស្នើសុំកំណត់ពាក្យសម្ងាត់សម្រាប់គណនី Puong នេះឡើងវិញ។ សូមជ្រើសរើសពាក្យសម្ងាត់ថ្មីនៅទីនេះ — តំណនេះប្រើបានមួយម៉ោង ហើយប្រើបានតែម្ដងគត់៖\n\n` +
        `${v.link}\n\n` +
        `ប្រសិនបើមិនមែនជាអ្នកទេ សូមមិនអើពើសារនេះ៖ ពាក្យសម្ងាត់របស់អ្នកមិនបានប្ដូរទេ។`,
    };
  }
  return {
    subject: 'Reset your Puong password',
    text:
      `Hi ${v.name},\n\n` +
      `Someone asked to reset the password for this Puong account. Choose a new one here — the link works for one hour and only once:\n\n` +
      `${v.link}\n\n` +
      `If this was not you, ignore this message: your password has not changed.`,
  };
}

export function passwordChanged(
  locale: Locale,
  v: { name: string; how: 'settings' | 'reset'; link: string },
): Message {
  if (locale === 'km') {
    const how =
      v.how === 'settings' ? 'ការកំណត់គណនីរបស់អ្នក' : 'តំណកំណត់ឡើងវិញ';
    return {
      subject: 'ពាក្យសម្ងាត់ Puong របស់អ្នកត្រូវបានប្ដូរ',
      text:
        `សួស្ដី ${v.name},\n\n` +
        `ពាក្យសម្ងាត់សម្រាប់គណនី Puong របស់អ្នកទើបតែត្រូវបានប្ដូរតាមរយៈ${how}។ ឧបករណ៍ផ្សេងទៀតទាំងអស់ត្រូវបានចេញពីគណនី។\n\n` +
        `ប្រសិនបើជាអ្នក មិនចាំបាច់ធ្វើអ្វីទេ។\n\n` +
        `ប្រសិនបើមិនមែនជាអ្នកទេ អាចមានអ្នកផ្សេងចូលប្រើគណនីរបស់អ្នក។ សូមកំណត់ពាក្យសម្ងាត់ឡើងវិញឥឡូវនេះ ហើយរក្សាសារនេះទុក៖\n\n` +
        `${v.link}`,
    };
  }
  const how = v.how === 'settings' ? 'your account settings' : 'a reset link';
  return {
    subject: 'Your Puong password was changed',
    text:
      `Hi ${v.name},\n\n` +
      `The password for your Puong account was just changed using ${how}. ` +
      `Every other device was signed out.\n\n` +
      `If that was you, there is nothing to do.\n\n` +
      `If it was not you, someone else may have access to your account. ` +
      `Reset the password now, and keep this message:\n\n` +
      `${v.link}`,
  };
}

export function invitation(
  locale: Locale,
  v: {
    name: string;
    owner: string;
    tree: string;
    role: string;
    days: number;
    link: string;
  },
): Message {
  const role = v.role.toLowerCase();
  if (locale === 'km') {
    return {
      subject: `${v.owner} បានអញ្ជើញអ្នកចូលរួម “${v.tree}” នៅលើ Puong`,
      text:
        `សួស្ដី ${v.name},\n\n` +
        `${v.owner} បានអញ្ជើញអ្នកចូលរួម “${v.tree}” នៅលើ Puong ជា${ROLE_KM[role] ?? role}។\n\n` +
        `សូមចូលគណនី ហើយឆ្លើយតបនៅទំព័រដើមរបស់អ្នក — ការអញ្ជើញនេះនៅបើកបាន ${v.days} ថ្ងៃ៖\n\n` +
        `${v.link}\n\n` +
        `ប្រសិនបើអ្នកមិនបានរំពឹងទុកការអញ្ជើញនេះទេ អ្នកអាចបដិសេធវានៅទីនោះ ឬគ្រាន់តែមិនអើពើសារនេះក៏បាន។`,
    };
  }
  return {
    subject: `${v.owner} invited you to “${v.tree}” on Puong`,
    text:
      `Hi ${v.name},\n\n` +
      `${v.owner} invited you to join “${v.tree}” on Puong as a ${role}.\n\n` +
      `Log in and answer on your home page — the invitation stays open for ${v.days} days:\n\n` +
      `${v.link}\n\n` +
      `If you were not expecting this, you can decline it there or simply ignore this message.`,
  };
}

export function newSignIn(
  locale: Locale,
  v: { name: string; device: string; when: string; link: string },
): Message {
  if (locale === 'km') {
    return {
      subject: 'ការចូលគណនី Puong ពីឧបករណ៍ថ្មី',
      text:
        `សួស្ដី ${v.name},\n\n` +
        `គណនី Puong របស់អ្នកទើបតែត្រូវបានចូលពីឧបករណ៍ដែលយើងមិនធ្លាប់ឃើញ៖\n\n` +
        `  ${v.device}\n  ${v.when}\n\n` +
        `ប្រសិនបើជាអ្នក មិនចាំបាច់ធ្វើអ្វីទេ។\n\n` +
        `ប្រសិនបើមិនមែនជាអ្នកទេ សូមកំណត់ពាក្យសម្ងាត់ឡើងវិញឥឡូវនេះ — វានឹងចេញគណនីពីឧបករណ៍ទាំងអស់៖\n\n` +
        `${v.link}`,
    };
  }
  return {
    subject: 'New sign-in to your Puong account',
    text:
      `Hi ${v.name},\n\n` +
      `Your Puong account was just signed in to from a device we have not seen before:\n\n` +
      `  ${v.device}\n  ${v.when}\n\n` +
      `If that was you, there is nothing to do.\n\n` +
      `If it was not you, reset your password now — that signs every device out:\n\n` +
      `${v.link}`,
  };
}

export function accountDeleted(locale: Locale, v: { name: string }): Message {
  if (locale === 'km') {
    return {
      subject: 'គណនី Puong របស់អ្នកត្រូវបានលុប',
      text:
        `សួស្ដី ${v.name},\n\n` +
        `គណនី Puong របស់អ្នក និងព័ត៌មានចូលគណនីរបស់អ្នកត្រូវបានលុបចោលហើយ។\n\n` +
        `ប្រសិនបើអ្នកមិនបានស្នើសុំទេ សូមទាក់ទងអ្នកគ្រប់គ្រងគេហទំព័រភ្លាមៗ។`,
    };
  }
  return {
    subject: 'Your Puong account was deleted',
    text:
      `Hi ${v.name},\n\n` +
      `Your Puong account and your sign-in details have been deleted.\n\n` +
      `If you did not ask for this, contact the person who runs this Puong installation straight away.`,
  };
}

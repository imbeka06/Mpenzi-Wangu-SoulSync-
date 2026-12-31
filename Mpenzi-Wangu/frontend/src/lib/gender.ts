// Gender of each partner. It decides who logs a menstrual cycle in Mwezi Care.
export type Gender = 'male' | 'female';

export const GENDER_OPTIONS: { key: Gender; label: string; hint: string }[] = [
  { key: 'female', label: 'Female', hint: 'Can log periods and symptoms in Mwezi Care' },
  { key: 'male', label: 'Male', hint: 'No periods. Opens Mwezi Care in Partner View' },
];

export const genderOf = (value: any): Gender | '' =>
  value === 'male' || value === 'female' ? value : '';

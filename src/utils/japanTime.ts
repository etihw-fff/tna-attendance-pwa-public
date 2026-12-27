const TNA_TIME_ZONE = 'Asia/Tokyo';

type BusinessPartType = 'year' | 'month' | 'day' | 'hour' | 'minute';

type BusinessParts = Record<BusinessPartType, string>;

export type BusinessDateTimeParts = {
  date: string;
  time: string;
  minutes: number;
};

const readBusinessPart = (
  values: ReadonlyMap<string, string>,
  type: BusinessPartType,
): string => {
  const value = values.get(type);
  if (!value) {
    throw new Error(`Business time invariant violation: missing ${type}`);
  }
  return value;
};

const businessParts = (date = new Date()): BusinessParts => {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('business date must be valid');
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TNA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const values = new Map(parts.map(({ type, value }) => [type, value]));
  return {
    year: readBusinessPart(values, 'year'),
    month: readBusinessPart(values, 'month'),
    day: readBusinessPart(values, 'day'),
    hour: readBusinessPart(values, 'hour'),
    minute: readBusinessPart(values, 'minute'),
  };
};

export const businessDateISO = (date = new Date()): string => {
  const p = businessParts(date);
  return `${p.year}-${p.month}-${p.day}`;
};

export const businessTimeHM = (date = new Date()): string => {
  const p = businessParts(date);
  return `${p.hour}:${p.minute}`;
};

export const businessDateTimeParts = (
  date = new Date(),
): BusinessDateTimeParts => {
  const p = businessParts(date);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
};

export const formatBusinessDateTime = (
  value: number,
  locale = 'ja-JP',
): string => {
  if (!Number.isFinite(value)) {
    throw new RangeError('business timestamp must be finite');
  }
  return new Intl.DateTimeFormat(locale, {
    timeZone: TNA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));
};

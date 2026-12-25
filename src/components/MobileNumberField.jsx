import { useState } from 'react';
import { useLanguage } from '../i18n/index.jsx';

export default function MobileNumberField({ value, onChange, required = true }) {
  const { tr } = useLanguage();
  const [touched, setTouched] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const number = (value ?? '').replace(/[\s().-]/g, '');
  const valid = (!required && !number) || /^(?:0|\+91)?[6-9]\d{9}$/.test(number);
  const error = touched && !valid;
  return <label className="purchase-mobile">{tr('Mobile number')}
    <input required={required} type="tel" inputMode="tel" autoComplete="off"
      pattern={required || number ? '(?:0|[+]91)?[6-9][0-9]{9}' : undefined} aria-invalid={error || undefined}
      title={tr('Enter a valid 10-digit Indian mobile number. 0 or +91 prefixes are accepted.')}
      value={number} onBlur={() => setTouched(Boolean(number))}
      onInvalid={() => setTouched(true)}
      onChange={(event) => {
        const next = event.target.value.replace(/[\s().-]/g, '');
        const limit = next.startsWith('+') ? 13 : next.startsWith('0') ? 11 : 10;
        const exceedsLimit = next.length > limit;
        setTooLong(exceedsLimit);
        if (!exceedsLimit && /^\+?\d*$/.test(next)) onChange(next);
      }} />
    {tooLong ? <small className="purchase-mobile-error" role="status">{tr('Mobile number must have 10 digits. Extra digits were ignored.')}</small> :
      error && <small className="purchase-mobile-error" role="alert">{tr('Enter a valid 10-digit Indian mobile number.')}</small>}
  </label>;
}

import { useId } from 'react';
import styles from './FormField.module.css';

interface FieldProps {
  label?: string;
  error?: string;
  children: React.ReactNode;
}

export const Field: React.FC<FieldProps> = ({ label, error, children }) => (
  <div className={styles.field}>
    {label && <span className={styles.label}>{label}</span>}
    {children}
    {error && <span className={styles.error}>{error}</span>}
  </div>
);

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { label?: string };

export const Input: React.FC<InputProps> = ({ label, ...props }) => {
 const generatedId = useId();
 const id = props.id ?? generatedId;
 return (
  <div className={styles.field}>
    {label && <label className={styles.label} htmlFor={id}>{label}</label>}
    <input className={styles.input} {...props} id={id} />
  </div>
);
};

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  options: { value: string | number; label: string }[];
};

export const Select: React.FC<SelectProps> = ({ label, options, ...props }) => {
 const generatedId = useId();
 const id = props.id ?? generatedId;
 return (
  <div className={styles.field}>
    {label && <label className={styles.label} htmlFor={id}>{label}</label>}
    <select className={styles.input} {...props} id={id}>
      {options.map(o => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  </div>
);
};

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string };

export const Textarea: React.FC<TextareaProps> = ({ label, ...props }) => {
 const generatedId = useId();
 const id = props.id ?? generatedId;
 return (
  <div className={styles.field}>
    {label && <label className={styles.label} htmlFor={id}>{label}</label>}
    <textarea className={`${styles.input} ${styles.textarea}`} {...props} id={id} />
  </div>
);
};

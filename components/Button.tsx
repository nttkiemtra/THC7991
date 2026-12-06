import React from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
}

const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  size = 'md',
  isLoading = false, 
  icon, 
  className = '', 
  disabled,
  ...props 
}) => {
  const sizeStyles = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-sm",
    lg: "px-6 py-2.5 text-base",
  };

  const baseStyle = `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed whitespace-normal text-center leading-snug ${sizeStyles[size]}`;
  
  const variants = {
    primary: "bg-primary hover:bg-primaryDark text-white shadow-md shadow-blue-200 focus:ring-blue-500",
    secondary: "bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 shadow-sm focus:ring-slate-400",
    outline: "border-2 border-primary text-primary hover:bg-blue-50 focus:ring-blue-500",
  };

  return (
    <button 
      className={`${baseStyle} ${variants[variant]} ${className}`} 
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : icon ? (
        <span className="shrink-0 flex items-center justify-center">{icon}</span>
      ) : null}
      <span className="min-w-0 break-words">{children}</span>
    </button>
  );
};

export default Button;
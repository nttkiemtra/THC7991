import React from 'react';
import { AppStep } from '../types';
import { CheckCircle2, Circle, ChevronRight } from 'lucide-react';

interface Props {
  currentStep: AppStep;
  setStep: (step: AppStep) => void;
  completedSteps: number;
}

const steps = [
  { id: AppStep.INPUT, label: 'Thông tin' },
  { id: AppStep.MATRIX, label: 'Ma trận' },
  { id: AppStep.SPECS, label: 'Bảng đặc tả' },
  { id: AppStep.EXAM, label: 'Đề thi' },
];

const StepIndicator: React.FC<Props> = ({ currentStep, setStep, completedSteps }) => {
  return (
    <div className="w-full bg-white border-b border-slate-200 py-2.5 px-2 sm:py-4 sm:px-6 mb-4 sm:mb-6 overflow-hidden">
      <div className="flex items-start sm:items-center justify-between max-w-4xl mx-auto">
        {steps.map((step, index) => {
          const isActive = currentStep === step.id;
          const isCompleted = step.id <= completedSteps;
          const isClickable = step.id <= completedSteps;

          return (
            <React.Fragment key={step.id}>
              <div
                onClick={() => isClickable && setStep(step.id)}
                className={`flex flex-col sm:flex-row items-center gap-1 sm:gap-2 cursor-pointer transition-colors shrink-0 ${!isClickable ? 'pointer-events-none opacity-50' : ''}`}
              >
                {isActive ? (
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-primary text-white flex items-center justify-center font-bold text-xs sm:text-sm shadow-md ring-2 ring-primary ring-offset-1 sm:ring-offset-2 shrink-0">
                    {index + 1}
                  </div>
                ) : isCompleted ? (
                  <CheckCircle2 className="w-7 h-7 sm:w-8 sm:h-8 text-green-500 shrink-0" />
                ) : (
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-slate-300 text-slate-400 flex items-center justify-center font-medium text-xs sm:text-sm shrink-0">
                    {index + 1}
                  </div>
                )}
                <span className={`text-[11px] sm:text-sm font-medium leading-tight text-center sm:text-left whitespace-nowrap ${isActive ? 'text-primary font-semibold' : 'text-slate-600'}`}>
                  {step.label}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div className="h-[2px] flex-1 bg-slate-200 mx-1 sm:mx-4 mt-3.5 sm:mt-0 relative min-w-[8px]">
                  <div
                    className="absolute top-0 left-0 h-full bg-green-500 transition-all duration-500"
                    style={{ width: step.id < completedSteps ? '100%' : '0%' }}
                  ></div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export default StepIndicator;

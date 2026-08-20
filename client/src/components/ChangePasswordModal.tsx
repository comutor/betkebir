import { useState, useEffect } from 'react';
import { X, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useToast } from "@/hooks/use-toast";

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function ChangePasswordModal({ isOpen, onClose, onSuccess }: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<{[key: string]: string}>({});
  const { toast } = useToast();

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    // Cleanup on unmount
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  const validateForm = () => {
    const newErrors: {[key: string]: string} = {};

    if (!currentPassword) {
      newErrors.currentPassword = 'Current password is required';
    }

    if (!newPassword) {
      newErrors.newPassword = 'New password is required';
    } else if (newPassword.length < 4) {
      newErrors.newPassword = 'Min. 4 Characters';
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your new password';
    } else if (newPassword !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      if (response.ok) {
        toast({
          title: "Password Changed",
          description: "Your password has been changed successfully. You will be logged out for security reasons.",
        });

        // Clear form
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');

        onSuccess();
        onClose();
      } else {
        const data = await response.json();
        toast({
          title: "Error",
          description: data.message || "Failed to change password",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Change password error:', error);
      toast({
        title: "Error",
        description: "An error occurred while changing password",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setErrors({});
    onClose();
  };

  if (!isOpen) return null;

  const passwordField = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    show: boolean,
    toggleShow: () => void,
    placeholder: string,
    error?: string,
    note?: string,
  ) => (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-bold text-foreground">{label}</label>
        <button
          type="button"
          onClick={toggleShow}
          className="text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      <div
        className={`flex h-12 items-center rounded-[9px] border bg-background px-4 focus-within:border-foreground ${
          error ? 'border-destructive' : 'border-border'
        }`}
      >
        <LockKeyhole className="mr-3 h-4 w-4 text-muted-foreground" />
        <input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={toggleShow}
          aria-label={show ? 'Hide password' : 'Show password'}
           className="ml-2 min-h-[36px] min-w-[36px] rounded-[9px] p-1.5 text-muted-foreground hover:bg-muted"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {note && !error && <p className="mt-1.5 text-[11px] text-muted-foreground">{note}</p>}
      {error && <p className="mt-1.5 text-[11px] font-semibold text-destructive">{error}</p>}
  );

  return (
    <div className="fixed inset-0 z-50 flex min-h-[100dvh] items-center justify-center overflow-y-auto bg-foreground/40 p-4">
      <div className="relative w-full max-w-[520px] rounded-[20px] border border-border bg-card p-5 text-foreground sm:p-8" onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="border-b border-border pb-6">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-[9px] border border-border bg-muted text-foreground">
                  <LockKeyhole className="h-5 w-5" />
                </span>
                <h2 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">Change password</h2>
              </div>
              <button
                onClick={handleClose}
                aria-label="Close"
                  className="flex h-10 w-10 items-center justify-center rounded-[9px] border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Once your password is changed, we'll log you out of all devices for security reasons, so you can use the new password.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-6 pt-6">
            {passwordField(
              'currentPassword',
              'Current password',
              currentPassword,
              setCurrentPassword,
              showCurrentPassword,
              () => setShowCurrentPassword(!showCurrentPassword),
              'Enter current password',
              errors.currentPassword,
            )}

            {passwordField(
              'newPassword',
              'New password',
              newPassword,
              setNewPassword,
              showNewPassword,
              () => setShowNewPassword(!showNewPassword),
              'Enter new password',
              errors.newPassword,
              'Min. 4 Characters',
            )}

            {passwordField(
              'confirmPassword',
              'Confirm new password',
              confirmPassword,
              setConfirmPassword,
              showConfirmPassword,
              () => setShowConfirmPassword(!showConfirmPassword),
              'Confirm new password',
              errors.confirmPassword,
              'Min. 4 Characters',
            )}

            {/* Submit Buttons */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isLoading}
                 className="flex min-h-[44px] flex-1 items-center justify-center rounded-[9px] border border-border bg-background text-sm font-extrabold text-foreground transition-colors hover:border-foreground hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading}
                 className="flex min-h-[44px] flex-1 items-center justify-center rounded-[9px] bg-success text-sm font-extrabold text-success-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success disabled:opacity-50"
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-background border-t-transparent"></span>
                    Changing...
                  </span>
                ) : (
                  'CHANGE PASSWORD'
                )}
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-foreground" strokeWidth={2.4} />
              <span>Your account stays secure</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { UserCircle, Shield, Plus, Lock, Key, Trash2, AlertTriangle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList, addEntity, updateEntity, deleteEntity, generateUUID, resetDatabase } from '../lib/api';
import { Card, Button } from '../components/ui';
import { UserProfile } from '../types';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { auth } from '../lib/firebase';

export default function Profiles() {
  const { currentUser } = useAuth();
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [requirePin, setRequirePin] = useState(false);
  const [pin, setPin] = useState('');

  // Reset form states
  const [resetEmail, setResetEmail] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  
  // Custom Pin Entry & Validation Modal States
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [profileToSwitch, setProfileToSwitch] = useState<UserProfile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  
  // OTP states
  const [isForgotPin, setIsForgotPin] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [otpStep, setOtpStep] = useState<'request' | 'verify'>('request');
  const [otpLoading, setOtpLoading] = useState(false);

  // Local active profile state (to emulate session without complex auth logic)
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToList<UserProfile>(currentUser.uid, 'profiles', setProfiles);
    return () => unsub();
  }, [currentUser]);

  useEffect(() => {
    // Determine active profile from local storage if available
    const savedProfileId = localStorage.getItem('activeProfileId');
    if (savedProfileId && profiles.some(p => p.id.toString() === savedProfileId)) {
       setActiveProfileId(savedProfileId);
    } else if (profiles.length > 0 && !activeProfileId) {
       // Default to first user or admin if nothing is stored
       setActiveProfileId(profiles[0].id);
       localStorage.setItem('activeProfileId', profiles[0].id.toString());
    }
  }, [profiles]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    // Se é o primeiro perfil, obriga a ser admin
    const isFirstProfile = profiles.length === 0;

    const payload: UserProfile = {
      id: generateUUID(),
      name,
      nickname,
      avatarPath: '', 
      isAdmin: isFirstProfile,
      requirePin,
      pin: requirePin ? pin : '',
      isDeleted: false,
      updatedAt: Date.now()
    };

    await addEntity(currentUser.uid, 'profiles', payload);
    closeModal();
  };

  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    await deleteEntity(currentUser.uid, 'profiles', id);
    if (activeProfileId === id) {
       setActiveProfileId(null);
       localStorage.removeItem('activeProfileId');
    }
  };

  const switchProfile = (profile: UserProfile) => {
    if (profile.requirePin) {
      setProfileToSwitch(profile);
      setIsPinModalOpen(true);
      setPinInput('');
      setPinError('');
      setIsForgotPin(false);
      setOtpStep('request');
    } else {
      setActiveProfileId(profile.id);
      localStorage.setItem('activeProfileId', profile.id.toString());
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (profileToSwitch?.pin === pinInput) {
      setActiveProfileId(profileToSwitch.id);
      localStorage.setItem('activeProfileId', profileToSwitch.id.toString());
      setIsPinModalOpen(false);
    } else {
      setPinError('PIN incorreto. Tente novamente.');
    }
  };

  const handleRequestOTP = async () => {
    if (!profileToSwitch || !profileToSwitch.isAdmin) return; // Normally only implemented for Admin as requested
    setOtpLoading(true);
    setPinError('');
    try {
      const res = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: profileToSwitch.id })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      
      setOtpStep('verify');
      alert('Se configurado, um E-mail com o código OTP foi enviado.');
    } catch (err: any) {
      setPinError(err.message || 'Erro ao solicitar OTP.');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileToSwitch || !currentUser) return;
    setOtpLoading(true);
    setPinError('');
    try {
      const res = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: profileToSwitch.id, otp: otpInput })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      // Successfully verified. Change PIN to newPinInput.
      await updateEntity(currentUser.uid, 'profiles', {
        ...profileToSwitch,
        pin: newPinInput
      });

      alert('PIN atualizado com sucesso!');
      setIsPinModalOpen(false);
    } catch (err: any) {
      setPinError(err.message || 'Erro ao verificar OTP.');
    } finally {
      setOtpLoading(false);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setName('');
    setNickname('');
    setRequirePin(false);
    setPin('');
  };

  const activeProfile = profiles.find(p => p.id.toString() === activeProfileId?.toString());
  const isAdmin = activeProfile?.isAdmin;

  const handleResetDatabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetLoading(true);

    try {
      if (!auth.currentUser) throw new Error("Usuário não autenticado");
      
      if (auth.currentUser.email !== resetEmail) {
        throw new Error("O e-mail não corresponde ao usuário atual");
      }

      const credential = EmailAuthProvider.credential(resetEmail, resetPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      
      await resetDatabase(auth.currentUser.uid);
      
      alert("Banco de dados resetado com sucesso.");
      setIsResetModalOpen(false);
      setResetEmail('');
      setResetPassword('');
      // Profiles are effectively empty now.
    } catch (err: any) {
      console.error(err);
      setResetError(err.message || 'Erro ao autenticar. Verifique suas credenciais.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-display font-bold text-text-primary">Perfis de Utilizador</h1>
        {isAdmin && (
          <Button onClick={() => setIsModalOpen(true)}>
            <Plus className="w-5 h-5 mr-2" />
            Novo Perfil
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {profiles.map(p => {
          const isActive = activeProfileId?.toString() === p.id.toString();
          return (
            <Card key={p.id} className={`p-6 border-2 transition-all ${isActive ? 'border-primary shadow-[0_0_15px_rgba(126,63,242,0.2)] bg-surface-variant' : 'border-border-subtle cursor-pointer hover:border-text-muted/50'}`} 
              {...(!isActive ? { onClick: () => switchProfile(p) } : {})}
            >
              <div className="flex flex-col items-center text-center space-y-3">
                <div className={`w-20 h-20 rounded-full flex items-center justify-center text-3xl font-bold
                    ${isActive ? 'bg-primary text-white' : 'bg-surface border-2 border-border-subtle text-text-muted'}
                `}>
                  {p.nickname.charAt(0).toUpperCase()}
                </div>
                
                <div>
                  <h3 className="font-semibold text-lg text-text-primary flex items-center justify-center gap-1.5 focus:outline-none">
                    {p.nickname}
                    {p.isAdmin && <Shield className="w-4 h-4 text-warning" title="Administrador" />}
                    {p.requirePin && <Lock className="w-3.5 h-3.5 text-text-muted" title="Protegido por PIN" />}
                  </h3>
                  <p className="text-sm text-text-muted">{p.name}</p>
                </div>
                
                <div className="pt-3 w-full">
                  {isActive ? (
                    <div className="space-y-2">
                       <span className="block w-full py-1.5 text-sm font-medium text-primary bg-primary/10 rounded-md">
                         Perfil Ativo
                       </span>
                       {p.isAdmin && (
                         <button 
                           onClick={(e) => {
                             e.stopPropagation();
                             setProfileToSwitch(p);
                             setIsPinModalOpen(true);
                             setIsForgotPin(true);
                             setOtpStep('request');
                             setPinInput('');
                             setPinError('');
                           }}
                           className="block w-full text-xs text-text-muted hover:text-primary transition-colors mt-2"
                         >
                           Esqueci/Alterar PIN
                         </button>
                       )}
                    </div>
                  ) : (
                    <span className="block w-full py-1.5 text-sm font-medium text-text-muted bg-surface rounded-md border border-border-subtle hover:text-text-primary">
                      Alternar Perfil
                    </span>
                  )}
                </div>
                
                {isAdmin && !isActive && (
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDelete(p.id); }}
                    className="absolute top-4 right-4 p-2 text-text-muted hover:text-error transition-colors"
                    title="Remover perfil"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>
            </Card>
          );
        })}

        {profiles.length === 0 && (
          <div className="col-span-full py-12 text-center">
            <UserCircle className="w-16 h-16 mx-auto mb-4 text-text-muted opacity-50" />
            <h3 className="text-lg font-medium text-text-primary">Nenhum perfil registado</h3>
            <p className="text-text-muted mt-1">Crie o seu primeiro perfil (Administrador) para começar.</p>
            <Button className="mt-6 mx-auto" onClick={() => setIsModalOpen(true)}>Criar Perfil</Button>
          </div>
        )}
      </div>

      {/* Danger Zone */}
      {isAdmin && (
        <div className="mt-12">
          <h2 className="text-xl font-display font-semibold text-error flex items-center gap-2 mb-4">
            <AlertTriangle className="w-6 h-6" /> Zona de Perigo
          </h2>
          <Card className="p-6 border-2 border-error/20 bg-error/5">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-text-primary">Resetar Banco de Dados</h3>
                <p className="text-sm text-text-muted mt-1">
                  Esta ação é irreversível. Todos os dados de transações, carteiras, orçamentos e contas serão permanentemente removidos para este usuário.
                </p>
              </div>
              <Button 
                variant="danger"
                className="whitespace-nowrap bg-error hover:bg-error/80 text-white"
                onClick={() => setIsResetModalOpen(true)}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Resetar Tudo
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Access PIN Modal */}
      {isPinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border-2 border-border-subtle shadow-2xl bg-surface">
            {!isForgotPin ? (
              <>
                <div className="flex items-center gap-3 text-text-primary mb-4">
                  <Lock className="w-6 h-6 text-primary" />
                  <h2 className="text-xl font-display font-bold">Perfil Protegido</h2>
                </div>
                
                <p className="text-sm text-text-muted mb-6">
                  O perfil <strong>{profileToSwitch?.nickname}</strong> exige um PIN para ser acessado.
                </p>

                {pinError && (
                  <div className="mb-4 p-3 bg-error/10 border border-error/30 rounded-lg text-sm text-error">
                    {pinError}
                  </div>
                )}

                <form onSubmit={handlePinSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-secondary">PIN de Acesso</label>
                    <input 
                      type="password" 
                      maxLength={4}
                      pattern="[0-9]{4}"
                      value={pinInput}
                      onChange={e => setPinInput(e.target.value)}
                      className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors tracking-widest text-center text-xl font-mono"
                      placeholder="••••"
                      required
                    />
                  </div>
                  
                  {profileToSwitch?.isAdmin && (
                    <div className="text-right">
                      <button 
                        type="button" 
                        onClick={() => setIsForgotPin(true)}
                        className="text-xs text-primary hover:text-primary/80 transition-colors underline bg-transparent border-none p-0 cursor-pointer"
                      >
                        Esqueci o PIN
                      </button>
                    </div>
                  )}

                  <div className="flex justify-end gap-3 pt-4">
                    <Button type="button" variant="secondary" onClick={() => setIsPinModalOpen(false)}>Cancelar</Button>
                    <Button type="submit">Acessar Perfil</Button>
                  </div>
                </form>
              </>
            ) : (
              // FORGOT PIN FLOW
              <>
                <div className="flex items-center gap-3 text-text-primary mb-4">
                  <button type="button" onClick={() => setIsForgotPin(false)} className="text-text-muted hover:text-text-primary transition-colors">
                     <ArrowLeft className="w-5 h-5" />
                  </button>
                  <h2 className="text-xl font-display font-bold">Recuperar PIN</h2>
                </div>
                
                {otpStep === 'request' ? (
                  <div className="space-y-6">
                    <p className="text-sm text-text-muted">
                      Para manter a segurança, uma OTP (One Time Password) será enviada para o seu e-mail cadastrado (riblude@gmail.com).
                    </p>
                    
                    {pinError && (
                      <div className="p-3 bg-error/10 border border-error/30 rounded-lg text-sm text-error">
                        {pinError}
                      </div>
                    )}
                    
                    <div className="flex justify-end gap-3 pt-2">
                       <Button type="button" variant="secondary" onClick={() => setIsPinModalOpen(false)}>Cancelar</Button>
                       <Button type="button" onClick={handleRequestOTP} disabled={otpLoading}>
                          {otpLoading ? 'Aguarde...' : 'Enviar Código'}
                       </Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleVerifyOTP} className="space-y-4">
                    <p className="text-sm text-text-muted">Informe o código que foi enviado para garantir a titularidade, e em seguida adicione um novo PIN de 4 dígitos.</p>

                    {pinError && (
                      <div className="p-3 bg-error/10 border border-error/30 rounded-lg text-sm text-error">
                        {pinError}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-secondary">Código OTP</label>
                      <input 
                        type="text" 
                        maxLength={6}
                        value={otpInput}
                        onChange={e => setOtpInput(e.target.value)}
                        className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors tracking-widest text-center font-mono"
                        placeholder="123456"
                        required
                      />
                    </div>
                    
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-secondary">Novo PIN</label>
                      <input 
                        type="password" 
                        maxLength={4}
                        pattern="[0-9]{4}"
                        value={newPinInput}
                        onChange={e => setNewPinInput(e.target.value)}
                        className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors tracking-widest text-center text-xl font-mono"
                        placeholder="••••"
                        required
                      />
                    </div>

                    <div className="flex justify-end gap-3 pt-4">
                      <Button type="button" variant="secondary" onClick={() => setIsPinModalOpen(false)}>Cancelar</Button>
                      <Button type="submit" disabled={otpLoading}>
                         {otpLoading ? 'Verificando...' : 'Atualizar PIN'}
                      </Button>
                    </div>
                  </form>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {/* Reset System Modal */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border-2 border-error/50 shadow-[0_0_30px_rgba(255,46,147,0.15)] bg-surface">
            <div className="flex items-center gap-3 text-error mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h2 className="text-xl font-display font-bold">Confirmação de Segurança</h2>
            </div>
            
            <p className="text-sm text-text-muted mb-6">
              Para prosseguir com o reset completo da conta, por favor confirme suas credenciais de acesso. Esta ação <span className="font-bold text-text-primary text-error">NÃO</span> pode ser desfeita.
            </p>

            {resetError && (
              <div className="mb-4 p-3 bg-error/10 border border-error/30 rounded-lg text-sm text-error">
                {resetError}
              </div>
            )}

            <form onSubmit={handleResetDatabase} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">E-mail</label>
                <input 
                  type="email" 
                  value={resetEmail}
                  onChange={e => setResetEmail(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-error transition-colors"
                  placeholder="Seu e-mail de login"
                  required
                />
              </div>
              
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Senha</label>
                <input 
                  type="password" 
                  value={resetPassword}
                  onChange={e => setResetPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-error transition-colors"
                  placeholder="••••••••"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => {
                  setIsResetModalOpen(false);
                  setResetError('');
                  setResetPassword('');
                }}>Cancelar</Button>
                <Button 
                  type="submit" 
                  className="bg-error hover:bg-error/80 text-white"
                  disabled={resetLoading}
                >
                  {resetLoading ? 'Autenticando...' : 'Confirmar e Resetar'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">Criar Novo Perfil</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Nome Completo</label>
                <input 
                  type="text" 
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Alcunha / Nome de Exibição</label>
                <input 
                  type="text" 
                  value={nickname}
                  onChange={e => setNickname(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
                  required
                />
              </div>
              
              <div className="pt-2 pb-2">
                <label className="flex items-center gap-3 cursor-pointer p-3 border border-border-subtle rounded-lg bg-surface-variant/50 hover:bg-surface-variant transition-colors">
                  <div className="bg-surface p-2 rounded-md border border-border-subtle">
                    <Key className="w-4 h-4 text-primary" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-medium text-text-primary">Proteger com PIN</div>
                    <div className="text-xs text-text-muted">Exigir senha para entrar neste perfil</div>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={requirePin}
                    onChange={e => setRequirePin(e.target.checked)}
                    className="w-5 h-5 rounded border-border-subtle text-primary focus:ring-primary bg-surface"
                  />
                </label>
              </div>

              {requirePin && (
                <div className="space-y-1.5 transition-all">
                  <label className="text-sm font-medium text-text-secondary">PIN de Acesso (4 dígitos)</label>
                  <input 
                    type="password" 
                    maxLength={4}
                    pattern="[0-9]{4}"
                    value={pin}
                    onChange={e => setPin(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors tracking-widest text-center text-xl font-mono"
                    placeholder="••••"
                    required={requirePin}
                  />
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit">Guardar Perfil</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}


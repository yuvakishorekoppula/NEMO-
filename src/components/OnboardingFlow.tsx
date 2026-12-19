import * as DocumentPicker from 'expo-document-picker';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  Volume2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { triggerHaptic } from '../services/hapticsAndNotifications';
import { makeSafeId } from '../services/storage';
import {
  CURRENCY_SYMBOLS,
  CurrencyCode,
  EXPENSE_CATEGORIES,
  ExtractedStatementRow,
  formatMoney,
  INCOME_SOURCES,
  NemoExpression,
  OnboardingStepId,
  UserProfile,
} from '../types';
import { apiUrl } from '../utils/api';
import { getReadableErrorMessage, parseMoneyInput, todayIsoDate } from '../utils/financeValidation';
import { NemoCharacter } from './NemoCharacter';

interface OnboardingFlowProps {
  profile: UserProfile;
  dark?: boolean;
  onSaveDraft: (updatedProfile: UserProfile) => Promise<void>;
  onComplete: (payload: {
    profile: UserProfile;
    manualBills: Array<{ description: string; amount: number; category: string }>;
    statementRows: ExtractedStatementRow[];
  }) => Promise<void>;
}

const STEPS: Array<{ id: OnboardingStepId; label: string }> = [
  { id: 'goals', label: 'Goals' },
  { id: 'income', label: 'Income' },
  { id: 'bills', label: 'Bills' },
  { id: 'statement', label: 'Statement' },
  { id: 'savings', label: 'Savings' },
  { id: 'summary', label: 'Summary' },
];

const GOAL_OPTIONS = [
  'Know what is safe to spend daily',
  'Stay within a monthly budget',
  'Build my savings coin jar',
  'Spot subscriptions & cut waste',
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  profile,
  dark = false,
  onSaveDraft,
  onComplete,
}) => {
  const [mode, setMode] = useState<'manual' | 'voice'>('manual');
  const [step, setStep] = useState<OnboardingStepId>(profile.onboardingStep || 'goals');
  const [completedSections, setCompletedSections] = useState<OnboardingStepId[]>(
    profile.completedSections || []
  );

  // Editable profile fields
  const [displayName, setDisplayName] = useState(profile.displayName || 'Friend');
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency || 'USD');
  const [primaryGoal, setPrimaryGoal] = useState(profile.primaryGoal || GOAL_OPTIONS[0]);
  const [incomeText, setIncomeText] = useState(
    profile.estimatedMonthlyIncome > 0 ? String(profile.estimatedMonthlyIncome) : '4500'
  );
  const [budgetText, setBudgetText] = useState(
    profile.overallMonthlyBudget > 0 ? String(profile.overallMonthlyBudget) : '3200'
  );
  const [savingsText, setSavingsText] = useState(
    profile.savingsTargetAmount > 0 ? String(profile.savingsTargetAmount) : '650'
  );

  const [manualBills, setManualBills] = useState<Array<{ id: string; description: string; amount: number; category: string }>>([
    { id: 'bill-rent', description: 'Rent / Housing', amount: 1500, category: 'Housing' },
    { id: 'bill-util', description: 'Utilities & Internet', amount: 120, category: 'Utilities' },
    { id: 'bill-subs', description: 'Subscriptions', amount: 45, category: 'Subscriptions' },
  ]);
  const [newBillDesc, setNewBillDesc] = useState('');
  const [newBillAmount, setNewBillAmount] = useState('');

  // Statement upload states
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: number;
    mimeType: string;
    uri: string;
  } | null>(null);
  const [statementStatus, setStatementStatus] = useState<
    'idle' | 'uploading' | 'extracting' | 'ready' | 'error'
  >('idle');
  const [statementStatusText, setStatementStatusText] = useState('');
  const [statementError, setStatementError] = useState<string | null>(null);
  const [statementSummary, setStatementSummary] = useState('');
  const [statementRows, setStatementRows] = useState<ExtractedStatementRow[]>([]);

  // Voice mode states
  const [isRecording, setIsRecording] = useState(false);
  const [isVoiceProcessing, setIsVoiceProcessing] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceReply, setVoiceReply] = useState(
    'Tap the mic and tell me your monthly take-home pay, main bills, or savings goal in your own words.'
  );
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Nemo mood
  const [nemoMood, setNemoMood] = useState<NemoExpression>('calm');
  const [nemoMessage, setNemoMessage] = useState(
    'Let us build a clear picture of your month—no long forms, promise.'
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (statementStatus === 'uploading' || statementStatus === 'extracting' || isVoiceProcessing) {
      setNemoMood('thinking');
    } else if (isSpeaking) {
      setNemoMood('speaking');
    } else if (step === 'summary' || statementStatus === 'ready') {
      setNemoMood('celebrating');
    } else {
      setNemoMood('calm');
    }
  }, [statementStatus, isVoiceProcessing, isSpeaking, step]);

  const markSectionDone = (sectionId: OnboardingStepId, nextStep?: OnboardingStepId) => {
    const nextDone = completedSections.includes(sectionId)
      ? completedSections
      : [...completedSections, sectionId];
    setCompletedSections(nextDone);
    setSubmitError(null);

    const parsedIncome = parseMoneyInput(incomeText);
    const parsedBudget = parseMoneyInput(budgetText);
    const parsedSavings = parseMoneyInput(savingsText);

    const updated: UserProfile = {
      ...profile,
      displayName: displayName.trim() || 'Friend',
      currency,
      primaryGoal,
      onboardingStep: nextStep || step,
      completedSections: nextDone,
      estimatedMonthlyIncome: parsedIncome !== null && parsedIncome >= 0 ? parsedIncome : 0,
      overallMonthlyBudget: parsedBudget !== null && parsedBudget >= 0 ? parsedBudget : 0,
      savingsTargetAmount: parsedSavings !== null && parsedSavings >= 0 ? parsedSavings : 0,
    };
    void onSaveDraft(updated).catch((err) => {
      setSubmitError(getReadableErrorMessage(err, 'Could not save setup progress.'));
    });
    if (nextStep) setStep(nextStep);
  };

  const handlePickStatement = async () => {
    void triggerHaptic('light');
    setStatementError(null);

    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/csv', 'text/plain', 'image/*'],
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }

      const asset = res.assets[0];
      const maxSize = 10 * 1024 * 1024;
      if (asset.size && asset.size > maxSize) {
        setStatementStatus('error');
        setStatementError('This file is larger than 10 MB. Please choose a smaller PDF statement.');
        return;
      }

      const mimeType = asset.mimeType || (asset.name.endsWith('.csv') ? 'text/csv' : 'application/pdf');
      setSelectedFile({
        name: asset.name,
        size: asset.size || 0,
        mimeType,
        uri: asset.uri,
      });

      setStatementStatus('uploading');
      setStatementStatusText('Reading selected document...');
      setNemoMessage('Reading your statement carefully...');

      const fileBlob = await fetch(asset.uri).then((r) => r.blob());

      let payload: { fileName: string; mimeType: string; base64Data?: string; textContent?: string };
      if (mimeType === 'text/csv' || mimeType === 'text/plain' || asset.name.endsWith('.csv')) {
        const textContent = await fileBlob.text();
        payload = { fileName: asset.name, mimeType, textContent };
      } else {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || '');
            resolve(result.includes(',') ? result.split(',')[1] : result);
          };
          reader.onerror = () => reject(new Error('Failed to read file bytes.'));
          reader.readAsDataURL(fileBlob);
        });
        payload = { fileName: asset.name, mimeType, base64Data };
      }

      setStatementStatus('extracting');
      setStatementStatusText('Extracting dates, descriptions, amounts & categories...');

      const apiRes = await fetch(apiUrl('/api/ai/parse-statement'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await apiRes.json();

      if (!apiRes.ok) {
        setStatementStatus('error');
        setStatementError(data.error || 'Could not extract transactions from this document.');
        setNemoMessage('Hmm, that file was tricky to read—you can try another PDF or continue manually.');
        void triggerHaptic('warning');
        return;
      }

      const rows: ExtractedStatementRow[] = Array.isArray(data.transactions)
        ? data.transactions.map((t: Partial<ExtractedStatementRow>) => ({
            id: makeSafeId('stmt'),
            date: String(t.date || todayIsoDate()),
            description: String(t.description || 'Statement Transaction'),
            amount: Math.max(0.01, Number(t.amount) || 0),
            type: t.type === 'income' ? 'income' : 'expense',
            category: String(t.category || (t.type === 'income' ? 'Salary' : 'Other')),
            isRecurring: Boolean(t.isRecurring),
          }))
        : [];

      if (rows.length === 0) {
        setStatementStatus('error');
        setStatementError('No clear transactions were detected in this file. Try another statement or continue with manual entry.');
        return;
      }

      setStatementRows(rows);
      setStatementSummary(String(data.summary || `Extracted ${rows.length} transactions from ${asset.name}.`));
      if (Number(data.estimatedMonthlyIncome) > 0) {
        setIncomeText(String(Math.round(Number(data.estimatedMonthlyIncome))));
      }
      setStatementStatus('ready');
      setStatementStatusText(`Extracted ${rows.length} transactions ready to review.`);
      setNemoMessage('Nice! Take a quick look at what I found and edit anything if needed.');
      markSectionDone('statement');
      void triggerHaptic('success');
    } catch (err) {
      setStatementStatus('error');
      setStatementError(err instanceof Error ? err.message : 'Unable to process statement.');
      void triggerHaptic('warning');
    }
  };

  const toggleVoiceRecording = async () => {
    setVoiceError(null);
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      void triggerHaptic('light');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setVoiceError('Recording was too short. Hold or tap to speak for at least a second.');
          return;
        }
        setIsVoiceProcessing(true);
        setNemoMessage('Listening and updating your profile...');
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const r = String(reader.result || '');
              resolve(r.includes(',') ? r.split(',')[1] : r);
            };
            reader.onerror = () => reject(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch(apiUrl('/api/ai/voice-onboard'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: blob.type || 'audio/webm',
              currentStep: step,
              existingDraft: {
                primaryGoal,
                estimatedMonthlyIncome: Number(incomeText) || 0,
                overallMonthlyBudget: Number(budgetText) || 0,
                savingsTargetAmount: Number(savingsText) || 0,
                bills: manualBills,
              },
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setVoiceError(data.error || 'Could not process voice input.');
            void triggerHaptic('warning');
            return;
          }

          setVoiceTranscript(data.transcript || '');
          const ext = data.extracted || {};
          if (ext.primaryGoal) {
            setPrimaryGoal(ext.primaryGoal);
            markSectionDone('goals');
          }
          if (Number(ext.estimatedMonthlyIncome) > 0) {
            setIncomeText(String(Math.round(Number(ext.estimatedMonthlyIncome))));
            markSectionDone('income');
          }
          if (Number(ext.overallMonthlyBudget) > 0) {
            setBudgetText(String(Math.round(Number(ext.overallMonthlyBudget))));
          }
          if (Number(ext.savingsTargetAmount) > 0) {
            setSavingsText(String(Math.round(Number(ext.savingsTargetAmount))));
            markSectionDone('savings');
          }
          if (Array.isArray(ext.bills) && ext.bills.length > 0) {
            setManualBills((prev) => [
              ...prev,
              ...ext.bills.map((b: { description: string; amount: number; category: string }) => ({
                id: makeSafeId('bill'),
                description: b.description,
                amount: Number(b.amount) || 0,
                category: b.category || 'Other',
              })),
            ]);
            markSectionDone('bills');
          }

          if (ext.replyText) {
            setVoiceReply(ext.replyText);
            setNemoMessage(ext.replyText);
          }

          if (data.replyAudioBase64) {
            const audio = new Audio(`data:audio/wav;base64,${data.replyAudioBase64}`);
            setIsSpeaking(true);
            audio.onended = () => setIsSpeaking(false);
            audio.onerror = () => setIsSpeaking(false);
            void audio.play().catch(() => setIsSpeaking(false));
          }
          void triggerHaptic('success');
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Voice processing failed.');
        } finally {
          setIsVoiceProcessing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      void triggerHaptic('medium');
    } catch {
      setVoiceError('Microphone access was blocked or unavailable. You can switch to Manual Mode anytime.');
    }
  };

  const handleFinishOnboarding = async () => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const parsedIncome = parseMoneyInput(incomeText);
      const parsedBudget = parseMoneyInput(budgetText);
      const parsedSavings = parseMoneyInput(savingsText);

      const finalProfile: UserProfile = {
        ...profile,
        displayName: displayName.trim() || 'Friend',
        currency,
        primaryGoal,
        onboardingComplete: true,
        onboardingStep: 'summary',
        completedSections: Array.from(new Set([...completedSections, 'goals', 'income', 'bills', 'savings'])),
        estimatedMonthlyIncome: parsedIncome !== null && parsedIncome >= 0 ? parsedIncome : 0,
        overallMonthlyBudget: parsedBudget !== null && parsedBudget >= 0 ? parsedBudget : 0,
        savingsTargetAmount: parsedSavings !== null && parsedSavings >= 0 ? parsedSavings : 0,
      };
      await onComplete({
        profile: finalProfile,
        manualBills: manualBills.filter((b) => b.amount > 0),
        statementRows,
      });
      void triggerHaptic('success');
    } catch (err) {
      setSubmitError(getReadableErrorMessage(err, 'Could not finish setup. Please try again.'));
      void triggerHaptic('warning');
    } finally {
      setSubmitting(false);
    }
  };

  const totalBillsAmt = manualBills.reduce((s, b) => s + (Number(b.amount) || 0), 0);
  const estIncomeNum = parseMoneyInput(incomeText) ?? 0;
  const estSavingsNum = parseMoneyInput(savingsText) ?? 0;
  const stmtIncomeCount = statementRows.filter((r) => r.type === 'income').length;
  const stmtExpenseCount = statementRows.filter((r) => r.type === 'expense').length;

  const bgMain = dark ? '#0D1514' : '#FAF8F5';
  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)';

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bgMain }} contentContainerStyle={styles.scrollWrap}>
      <View style={styles.container}>
        {/* Top Mode Switcher: Manual vs Voice */}
        <View style={styles.headerRow}>
          <Text style={[styles.brandSmall, { color: textPrimary }]} className="font-display">
            NEMO Setup
          </Text>
          <View style={[styles.modeToggle, { backgroundColor: dark ? '#1C2C29' : '#ECEAE4' }]}>
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setMode('manual');
              }}
              style={[styles.modeBtn, mode === 'manual' && { backgroundColor: cardBg }]}
            >
              <Text style={[styles.modeText, { color: mode === 'manual' ? textPrimary : textMuted }]}>
                Manual
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setMode('voice');
              }}
              style={[styles.modeBtn, mode === 'voice' && { backgroundColor: cardBg }]}
            >
              <Mic size={14} color={mode === 'voice' ? '#0D7A6F' : textMuted} />
              <Text style={[styles.modeText, { color: mode === 'voice' ? textPrimary : textMuted }]}>
                Voice
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Resumable Non-Linear Stepper */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stepperRow}>
          {STEPS.map((s) => {
            const isActive = step === s.id;
            const isDone = completedSections.includes(s.id);
            return (
              <Pressable
                key={s.id}
                onPress={() => {
                  void triggerHaptic('light');
                  setStep(s.id);
                }}
                style={[
                  styles.stepChip,
                  {
                    backgroundColor: isActive ? '#0D7A6F' : cardBg,
                    borderColor: isActive ? '#0D7A6F' : borderHairline,
                  },
                ]}
              >
                {isDone && !isActive && <Check size={13} color="#0D7A6F" />}
                <Text
                  style={[
                    styles.stepChipText,
                    { color: isActive ? '#FFFFFF' : isDone ? '#0D7A6F' : textMuted },
                  ]}
                >
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Living Nemo Guide Bar */}
        <View style={[styles.nemoGuideCard, { backgroundColor: cardBg, borderColor: borderHairline }]}>
          <NemoCharacter
            variant="companion"
            expression={nemoMood}
            size={84}
            dark={dark}
            showCoinDrop={step === 'savings' || step === 'summary'}
            onPress={() => setNemoMessage('You can jump back to any step above or switch between Voice and Manual anytime!')}
          />
          <View style={styles.nemoBubbleTextWrap}>
            <Text style={[styles.nemoLabel, { color: '#0D7A6F' }]}>Nemo</Text>
            <Text style={[styles.nemoMsgText, { color: textPrimary }]}>{nemoMessage}</Text>
          </View>
        </View>

        {/* VOICE MODE PANEL */}
        {mode === 'voice' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              Talk naturally with Nemo
            </Text>
            <Text style={[styles.cardDesc, { color: textMuted }]}>
              Share your monthly income, main bills (like rent or subscriptions), or savings goal. Nemo fills in your steps automatically.
            </Text>

            <View style={styles.voiceCenter}>
              <Pressable
                onPress={toggleVoiceRecording}
                disabled={isVoiceProcessing}
                style={[
                  styles.micButton,
                  { backgroundColor: isRecording ? '#E11D48' : '#0D7A6F' },
                ]}
              >
                {isVoiceProcessing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : isRecording ? (
                  <MicOff size={28} color="#FFFFFF" />
                ) : (
                  <Mic size={28} color="#FFFFFF" />
                )}
              </Pressable>
              <Text style={[styles.micHint, { color: textPrimary }]}>
                {isVoiceProcessing
                  ? 'Nemo is listening & extracting details...'
                  : isRecording
                  ? 'Recording... Tap to finish'
                  : 'Tap to speak to Nemo'}
              </Text>
            </View>

            {voiceTranscript ? (
              <View style={[styles.transcriptBox, { backgroundColor: dark ? '#1C2C29' : '#F4F6F5' }]}>
                <Text style={[styles.transcriptLabel, { color: textMuted }]}>You said</Text>
                <Text style={[styles.transcriptBody, { color: textPrimary }]}>{voiceTranscript}</Text>
              </View>
            ) : null}

            <View style={[styles.transcriptBox, { backgroundColor: 'rgba(13, 122, 111, 0.08)' }]}>
              <View style={styles.replyHeader}>
                <Volume2 size={14} color="#0D7A6F" />
                <Text style={[styles.transcriptLabel, { color: '#0D7A6F' }]}>Nemo response</Text>
              </View>
              <Text style={[styles.transcriptBody, { color: textPrimary }]}>{voiceReply}</Text>
            </View>

            {voiceError && (
              <View style={styles.errorBox}>
                <AlertCircle size={16} color="#BE123C" />
                <Text style={styles.errorText}>{voiceError}</Text>
              </View>
            )}

            {/* Live Extracted Snapshot */}
            <View style={[styles.liveDraftSummary, { borderColor: borderHairline }]}>
              <Text style={[styles.draftHeading, { color: textMuted }]}>Captured so far (tap any tab above to refine)</Text>
              <Text style={[styles.draftLine, { color: textPrimary }]} className="tabular-nums">
                Goal: {primaryGoal} · Income: {formatMoney(estIncomeNum, currency, 0)}/mo · Savings target: {formatMoney(estSavingsNum, currency, 0)}/mo
              </Text>
            </View>

            <View style={styles.navActionsRow}>
              <Pressable
                onPress={() => setMode('manual')}
                style={[styles.secondaryBtn, { borderColor: borderHairline }]}
              >
                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>Edit in Manual</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  markSectionDone('goals');
                  markSectionDone('income');
                  setStep('statement');
                  setMode('manual');
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Next: Bank Statement</Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {/* MANUAL MODE STEPS */}
        {mode === 'manual' && step === 'goals' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              First, what matters most right now?
            </Text>
            <View style={styles.fieldRow}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Your name</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Alex"
                  style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                />
              </View>
              <View style={{ width: 100, gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Currency</Text>
                <Pressable
                  onPress={() => {
                    const list: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'];
                    const next = list[(list.indexOf(currency) + 1) % list.length];
                    setCurrency(next);
                  }}
                  style={[styles.input, { justifyContent: 'center', borderColor: borderHairline }]}
                >
                  <Text style={{ color: textPrimary, fontWeight: '600' }}>
                    {currency} ({CURRENCY_SYMBOLS[currency]})
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.optionsList}>
              {GOAL_OPTIONS.map((opt) => {
                const selected = primaryGoal === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => {
                      void triggerHaptic('light');
                      setPrimaryGoal(opt);
                    }}
                    style={[
                      styles.optionCard,
                      {
                        borderColor: selected ? '#0D7A6F' : borderHairline,
                        backgroundColor: selected ? 'rgba(13, 122, 111, 0.08)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.optionText, { color: textPrimary }]}>{opt}</Text>
                    {selected && <CheckCircle2 size={18} color="#0D7A6F" />}
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => {
                void triggerHaptic('medium');
                markSectionDone('goals', 'income');
              }}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Continue</Text>
              <ArrowRight size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        )}

        {mode === 'manual' && step === 'income' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              Estimated monthly take-home income
            </Text>
            <Text style={[styles.cardDesc, { color: textMuted }]}>
              An estimate is totally fine—we will label it clearly on your dashboard until you log or upload paychecks.
            </Text>

            <View style={styles.presetRow}>
              {[2500, 4000, 5500, 7500].map((val) => (
                <Pressable
                  key={val}
                  onPress={() => {
                    void triggerHaptic('light');
                    setIncomeText(String(val));
                  }}
                  style={[
                    styles.presetChip,
                    {
                      borderColor: Number(incomeText) === val ? '#0D7A6F' : borderHairline,
                      backgroundColor: Number(incomeText) === val ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.presetText, { color: textPrimary }]} className="tabular-nums">
                    {formatMoney(val, currency, 0)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={incomeText}
              onChangeText={setIncomeText}
              keyboardType="numeric"
              placeholder="4500"
              style={[styles.bigAmountInput, { color: textPrimary, borderColor: borderHairline }]}
            />

            <View style={styles.navActionsRow}>
              <Pressable onPress={() => setStep('goals')} style={[styles.secondaryBtn, { borderColor: borderHairline }]}>
                <ArrowLeft size={16} color={textPrimary} />
                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>Back</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void triggerHaptic('medium');
                  markSectionDone('income', 'bills');
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Next: Monthly Bills</Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {mode === 'manual' && step === 'bills' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              Regular monthly bills & essentials
            </Text>
            <Text style={[styles.cardDesc, { color: textMuted }]}>
              Adjust these estimates or add another fixed expense. If you upload a statement next, you can merge or replace them.
            </Text>

            <View style={styles.billsList}>
              {manualBills.map((bill) => (
                <View key={bill.id} style={[styles.billRow, { borderColor: borderHairline }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.billName, { color: textPrimary }]}>{bill.description}</Text>
                    <Text style={[styles.billMeta, { color: textMuted }]}>{bill.category}</Text>
                  </View>
                  <TextInput
                    value={String(bill.amount)}
                    onChangeText={(txt: string) => {
                      const val = Number(txt.replace(/[^0-9.]/g, '')) || 0;
                      setManualBills((prev) =>
                        prev.map((b) => (b.id === bill.id ? { ...b, amount: val } : b))
                      );
                    }}
                    keyboardType="numeric"
                    style={[styles.billAmtInput, { color: textPrimary, borderColor: borderHairline }]}
                  />
                  <Pressable
                    onPress={() => setManualBills((prev) => prev.filter((b) => b.id !== bill.id))}
                    style={styles.iconHitbox}
                  >
                    <Trash2 size={16} color="#94A3B8" />
                  </Pressable>
                </View>
              ))}
            </View>

            <View style={styles.addBillRow}>
              <TextInput
                value={newBillDesc}
                onChangeText={setNewBillDesc}
                placeholder="Add bill (e.g. Phone)"
                style={[styles.input, { flex: 1, color: textPrimary, borderColor: borderHairline }]}
              />
              <TextInput
                value={newBillAmount}
                onChangeText={setNewBillAmount}
                placeholder="60"
                keyboardType="numeric"
                style={[styles.input, { width: 78, color: textPrimary, borderColor: borderHairline }]}
              />
              <Pressable
                onPress={() => {
                  const amt = Number(newBillAmount);
                  if (!newBillDesc.trim() || !amt || amt <= 0) return;
                  setManualBills((prev) => [
                    ...prev,
                    { id: makeSafeId('bill'), description: newBillDesc.trim(), amount: amt, category: 'Utilities' },
                  ]);
                  setNewBillDesc('');
                  setNewBillAmount('');
                  void triggerHaptic('light');
                }}
                style={styles.addSmallBtn}
              >
                <Plus size={18} color="#FFFFFF" />
              </Pressable>
            </View>

            <View style={styles.navActionsRow}>
              <Pressable onPress={() => setStep('income')} style={[styles.secondaryBtn, { borderColor: borderHairline }]}>
                <ArrowLeft size={16} color={textPrimary} />
                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>Back</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void triggerHaptic('medium');
                  markSectionDone('bills', 'statement');
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Next: Bank Statement</Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {mode === 'manual' && step === 'statement' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              Upload your latest bank statement (optional)
            </Text>
            <Text style={[styles.cardDesc, { color: textMuted }]}>
              Select a PDF statement (or CSV/image). Nemo extracts transactions, detects income vs. expenses, categorises them, and lets you review everything.
            </Text>

            <Pressable onPress={handlePickStatement} style={[styles.uploadZone, { borderColor: '#0D7A6F' }]}>
              <UploadCloud size={26} color="#0D7A6F" />
              <Text style={[styles.uploadTitle, { color: textPrimary }]}>
                {selectedFile ? `Replace: ${selectedFile.name}` : 'Select PDF bank statement'}
              </Text>
              <Text style={[styles.uploadSub, { color: textMuted }]}>
                Supports PDF, CSV, or statement image up to 10 MB
              </Text>
            </Pressable>

            {/* Selected Document Preview */}
            {selectedFile && (
              <View style={[styles.previewBox, { borderColor: borderHairline }]}>
                <View style={styles.previewHeader}>
                  <FileText size={16} color="#0D7A6F" />
                  <Text style={[styles.previewFileName, { color: textPrimary }]} numberOfLines={1}>
                    {selectedFile.name}
                  </Text>
                  <Text style={[styles.previewMeta, { color: textMuted }]}>
                    {Math.max(1, Math.round(selectedFile.size / 1024))} KB
                  </Text>
                </View>

                {selectedFile.mimeType === 'application/pdf' ? (
                  <View style={styles.iframePreviewWrap}>
                    <iframe
                      title="Bank statement PDF preview"
                      src={selectedFile.uri}
                      style={{ width: '100%', height: 190, border: 'none', borderRadius: 10 }}
                    />
                  </View>
                ) : selectedFile.mimeType.startsWith('image/') ? (
                  <img
                    src={selectedFile.uri}
                    alt="Statement preview"
                    style={{ width: '100%', maxHeight: 190, objectFit: 'contain', borderRadius: 10 }}
                  />
                ) : (
                  <Text style={[styles.previewMeta, { color: textMuted }]}>
                    Document selected and ready for parsing.
                  </Text>
                )}
              </View>
            )}

            {/* Processing Status */}
            {(statementStatus === 'uploading' || statementStatus === 'extracting') && (
              <View style={[styles.statusBanner, { backgroundColor: 'rgba(13, 122, 111, 0.08)' }]}>
                <ActivityIndicator color="#0D7A6F" size="small" />
                <Text style={[styles.statusText, { color: '#0D7A6F' }]}>{statementStatusText}</Text>
              </View>
            )}

            {/* Clear Error Message */}
            {statementStatus === 'error' && statementError && (
              <View style={styles.errorBox}>
                <AlertCircle size={16} color="#BE123C" />
                <Text style={styles.errorText}>{statementError}</Text>
              </View>
            )}

            {/* Extracted Financial Summary & Editable Review */}
            {statementStatus === 'ready' && (
              <View style={{ gap: 12 }}>
                <View style={[styles.summaryCallout, { backgroundColor: 'rgba(13, 122, 111, 0.08)' }]}>
                  <View style={styles.replyHeader}>
                    <Sparkles size={15} color="#0D7A6F" />
                    <Text style={[styles.transcriptLabel, { color: '#0D7A6F' }]}>
                      Statement Summary · {stmtIncomeCount} income · {stmtExpenseCount} expenses
                    </Text>
                  </View>
                  <Text style={[styles.transcriptBody, { color: textPrimary }]}>{statementSummary}</Text>
                </View>

                <Text style={[styles.label, { color: textMuted }]}>
                  Review & correct extracted transactions ({statementRows.length})
                </Text>

                <View style={{ gap: 8 }}>
                  {statementRows.map((row) => (
                    <View key={row.id} style={[styles.reviewRow, { borderColor: borderHairline }]}>
                      <View style={styles.reviewTop}>
                        <TextInput
                          value={row.description}
                          onChangeText={(txt: string) =>
                            setStatementRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, description: txt } : r))
                            )
                          }
                          style={[styles.reviewDescInput, { color: textPrimary }]}
                        />
                        <TextInput
                          value={String(row.amount)}
                          keyboardType="numeric"
                          onChangeText={(txt: string) => {
                            const val = Number(txt.replace(/[^0-9.]/g, '')) || 0;
                            setStatementRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, amount: val } : r))
                            );
                          }}
                          style={[styles.reviewAmtInput, { color: row.type === 'income' ? '#0D7A6F' : textPrimary, borderColor: borderHairline }]}
                        />
                      </View>
                      <View style={styles.reviewBottom}>
                        <TextInput
                          value={row.date}
                          onChangeText={(txt: string) =>
                            setStatementRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, date: txt } : r))
                            )
                          }
                          style={[styles.reviewDateInput, { color: textMuted }]}
                        />
                        <Pressable
                          onPress={() =>
                            setStatementRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? {
                                      ...r,
                                      type: r.type === 'income' ? 'expense' : 'income',
                                      category: r.type === 'income' ? 'Other' : 'Salary',
                                    }
                                  : r
                              )
                            )
                          }
                          style={[styles.inlineToggleBtn, { borderColor: borderHairline }]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '600', color: row.type === 'income' ? '#0D7A6F' : '#B45309' }}>
                            {row.type === 'income' ? 'Income' : 'Expense'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            const pool = row.type === 'income' ? INCOME_SOURCES : EXPENSE_CATEGORIES;
                            const idx = pool.indexOf(row.category as never);
                            const nextCat = pool[(idx + 1) % pool.length];
                            setStatementRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, category: nextCat } : r))
                            );
                          }}
                          style={[styles.inlineToggleBtn, { borderColor: borderHairline }]}
                        >
                          <Text style={{ fontSize: 12, color: textPrimary }}>{row.category}</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setStatementRows((prev) => prev.filter((r) => r.id !== row.id))}
                          style={styles.iconHitbox}
                        >
                          <Trash2 size={15} color="#94A3B8" />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.navActionsRow}>
              <Pressable onPress={() => setStep('bills')} style={[styles.secondaryBtn, { borderColor: borderHairline }]}>
                <ArrowLeft size={16} color={textPrimary} />
                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>Back</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void triggerHaptic('medium');
                  if (statementRows.length > 0) {
                    markSectionDone('statement', 'savings');
                  } else {
                    setStep('savings');
                  }
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {statementRows.length > 0 ? 'Use Extracted Data' : 'Skip for now'}
                </Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {mode === 'manual' && step === 'savings' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              Set your monthly budget & savings jar target
            </Text>
            <Text style={[styles.cardDesc, { color: textMuted }]}>
              Choose a monthly spending cap and how much you want to tuck into Nemo's jar each month.
            </Text>

            <View style={{ gap: 8 }}>
              <Text style={[styles.label, { color: textMuted }]}>Monthly savings target</Text>
              <View style={styles.presetRow}>
                {[300, 500, 750, 1000].map((val) => (
                  <Pressable
                    key={val}
                    onPress={() => {
                      void triggerHaptic('light');
                      setSavingsText(String(val));
                    }}
                    style={[
                      styles.presetChip,
                      {
                        borderColor: Number(savingsText) === val ? '#D97706' : borderHairline,
                        backgroundColor: Number(savingsText) === val ? 'rgba(217, 119, 6, 0.1)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: textPrimary }]} className="tabular-nums">
                      {formatMoney(val, currency, 0)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={savingsText}
                onChangeText={setSavingsText}
                keyboardType="numeric"
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
            </View>

            <View style={{ gap: 8 }}>
              <Text style={[styles.label, { color: textMuted }]}>Overall monthly spending budget</Text>
              <TextInput
                value={budgetText}
                onChangeText={setBudgetText}
                keyboardType="numeric"
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
            </View>

            <View style={styles.navActionsRow}>
              <Pressable onPress={() => setStep('statement')} style={[styles.secondaryBtn, { borderColor: borderHairline }]}>
                <ArrowLeft size={16} color={textPrimary} />
                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>Back</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void triggerHaptic('medium');
                  markSectionDone('savings', 'summary');
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Review Profile</Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {mode === 'manual' && step === 'summary' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <Text style={[styles.cardTitle, { color: textPrimary }]} className="font-display">
              Your NEMO financial profile is ready
            </Text>
            <Text style={[styles.cardDesc, { color: textMuted }]}>
              Tap any section chip above to make edits, or launch your personalized dashboard.
            </Text>

            <View style={[styles.summaryGrid, { borderColor: borderHairline }]}>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryKey, { color: textMuted }]}>Primary focus</Text>
                <Text style={[styles.summaryVal, { color: textPrimary }]}>{primaryGoal}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryKey, { color: textMuted }]}>Monthly income baseline</Text>
                <Text style={[styles.summaryVal, { color: textPrimary }]} className="tabular-nums">
                  {formatMoney(estIncomeNum, currency, 0)} · {stmtIncomeCount > 0 ? 'Statement + Est.' : 'Estimate'}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryKey, { color: textMuted }]}>Fixed bills entered</Text>
                <Text style={[styles.summaryVal, { color: textPrimary }]} className="tabular-nums">
                  {formatMoney(totalBillsAmt, currency, 0)} ({manualBills.length} items)
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryKey, { color: textMuted }]}>Uploaded statement rows</Text>
                <Text style={[styles.summaryVal, { color: textPrimary }]} className="tabular-nums">
                  {statementRows.length > 0 ? `${statementRows.length} transactions ready` : 'None uploaded'}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryKey, { color: textMuted }]}>Monthly budget / Savings</Text>
                <Text style={[styles.summaryVal, { color: '#0D7A6F' }]} className="tabular-nums">
                  {formatMoney(Number(budgetText) || 0, currency, 0)} / {formatMoney(estSavingsNum, currency, 0)}
                </Text>
              </View>
            </View>

            {submitError && (
              <View style={styles.errorBox}>
                <AlertCircle size={16} color="#BE123C" />
                <Text style={styles.errorText}>{submitError}</Text>
              </View>
            )}

            <View style={styles.navActionsRow}>
              <Pressable onPress={() => setStep('savings')} style={[styles.secondaryBtn, { borderColor: borderHairline }]}>
                <ArrowLeft size={16} color={textPrimary} />
                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>Edit</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleFinishOnboarding()}
                disabled={submitting}
                style={styles.primaryBtn}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryBtnText}>Open my dashboard</Text>
                    <CheckCircle2 size={18} color="#FFFFFF" />
                  </>
                )}
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollWrap: {
    flexGrow: 1,
    alignItems: 'center',
    padding: 18,
    paddingBottom: 40,
  },
  container: {
    width: '100%',
    maxWidth: 620,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  brandSmall: {
    fontSize: 19,
    fontWeight: '700',
  },
  modeToggle: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    gap: 4,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: 9,
  },
  modeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  stepperRow: {
    gap: 8,
    paddingVertical: 2,
  },
  stepChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
  },
  stepChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  nemoGuideCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  nemoBubbleTextWrap: {
    flex: 1,
    gap: 3,
  },
  nemoLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  nemoMsgText: {
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: 14,
    lineHeight: 20,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  bigAmountInput: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 22,
    fontWeight: '700',
  },
  optionsList: {
    gap: 10,
  },
  optionCard: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionText: {
    fontSize: 15,
    fontWeight: '500',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
  },
  presetText: {
    fontSize: 14,
    fontWeight: '600',
  },
  billsList: {
    gap: 8,
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  billName: {
    fontSize: 14,
    fontWeight: '600',
  },
  billMeta: {
    fontSize: 12,
  },
  billAmtInput: {
    width: 82,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '600',
  },
  addBillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addSmallBtn: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0D7A6F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHitbox: {
    minWidth: 38,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadZone: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(13, 122, 111, 0.04)',
  },
  uploadTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  uploadSub: {
    fontSize: 12,
  },
  previewBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewFileName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  previewMeta: {
    fontSize: 12,
  },
  iframePreviewWrap: {
    overflow: 'hidden',
    borderRadius: 10,
    backgroundColor: '#F1EFEA',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.25)',
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#BE123C',
  },
  summaryCallout: {
    padding: 14,
    borderRadius: 14,
    gap: 6,
  },
  reviewRow: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  reviewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reviewDescInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    minHeight: 36,
  },
  reviewAmtInput: {
    width: 86,
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '700',
  },
  reviewBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  reviewDateInput: {
    fontSize: 12,
    width: 92,
    minHeight: 32,
  },
  inlineToggleBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  voiceCenter: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  micButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micHint: {
    fontSize: 14,
    fontWeight: '600',
  },
  transcriptBox: {
    padding: 12,
    borderRadius: 12,
    gap: 4,
  },
  replyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  transcriptLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  transcriptBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  liveDraftSummary: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 4,
  },
  draftHeading: {
    fontSize: 12,
  },
  draftLine: {
    fontSize: 13,
    fontWeight: '600',
  },
  summaryGrid: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryKey: {
    fontSize: 13,
  },
  summaryVal: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
    flexShrink: 1,
  },
  navActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

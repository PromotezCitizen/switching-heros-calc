/**
 * 불러오기 창의 "휴대폰 USB 로 불러오기": USB (WebUSB + ADB) 로 게임 저장 파일을 읽어 입력 칸을 채운다.
 * 읽은 파일은 이 브라우저 안에서만 다루고, 필요한 값만 꺼낸 뒤 원본은 버린다. 채우고 나면 · 창을 닫으면 USB 연결을 끊는다.
 * PC 크롬·엣지 (보안 연결) 에서만 버튼을 보이고, 그 밖에는 안 되는 이유를 알린다.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Group, List, Stack, Text } from '@mantine/core';
import type { Adb } from '@yume-chan/adb';
import { CONSTS } from '@/CONSTS';
import { useStatTables } from '@/data/statTables';
import { useCalcStore } from '@/store/useCalcStore';
import SaveImportNotes from '@/usb/SaveImportNotes';
import { importSaveFiles, missingSaveKinds, replaceImportedValues, saveFileFor } from '@/usb/saveImport/readSaveFiles';
import { SAVE_FILE_KINDS, type SaveFileKind } from '@/usb/saveImport/importSave';
import { downloadRawExport, rawExportFileName, rawExportOf } from '@/usb/saveImport/rawExport';
import {
  connectPhone,
  PhoneNoAnswerError,
  readSaveFile,
  saveImportAvailability,
  type SaveFileEntry,
} from '@/usb/usbAdb';
import { importRecordValues } from '@/load/importRecord';

const { SAVE_IMPORT_TABLES, STEP_COUNT, PHONE_ANSWER_MS } = CONSTS.usb;
const MS_PER_SECOND = 1000;
/** 안내 단계 번호 1 ~ STEP_COUNT (번역 usb.steps.<번호>) */
const USB_STEP_NUMBERS = Array.from({ length: STEP_COUNT }, (_, index) => index + 1);

type Step = 'idle' | 'connecting' | 'connected' | 'importing' | 'exporting' | 'done';

export default function UsbImportSection() {
  const { t: translate } = useTranslation();
  const [adb, setAdb] = useState<Adb>();
  const [files, setFiles] = useState<SaveFileEntry[]>([]);
  const [step, setStep] = useState<Step>('idle');
  const [message, setMessage] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const tables = useStatTables(SAVE_IMPORT_TABLES);
  const setValues = useCalcStore((state) => state.setValues);
  const [availability] = useState(saveImportAvailability);
  const missingKinds = missingSaveKinds(files.map((file) => file.name));

  // 창을 닫아 이 부분이 사라지면 USB 연결도 끊는다
  const adbRef = useRef<Adb>(undefined);
  adbRef.current = adb;
  useEffect(() => () => void adbRef.current?.close().catch(() => undefined), []);

  const disconnect = async (connected: Adb | undefined) => {
    setAdb(undefined);
    await connected?.close().catch(() => undefined);
  };

  const onConnect = async () => {
    setStep('connecting');
    setNotes([]);
    try {
      const connected = await connectPhone((stage) => setMessage(translate(`usb.stages.${stage}`)));
      if (!connected) {
        setStep('idle');
        setMessage(translate('usb.cancelled'));
        return;
      }
      setAdb(connected.adb);
      setFiles(connected.files);
      setStep('connected');
      setMessage(translate('usb.connected', { serial: connected.adb.serial }));
    } catch (error) {
      setStep('idle');
      setMessage(
        error instanceof PhoneNoAnswerError
          ? translate('usb.noAnswer', { seconds: PHONE_ANSWER_MS / MS_PER_SECOND })
          : translate('usb.failed', { error: String(error) }),
      );
    }
  };

  const onImport = async () => {
    if (!adb || tables.status !== 'ready') return;
    setStep('importing');
    try {
      const outcome = await importSaveFiles(
        files.map((file) => file.name),
        (name) => readSaveFile(adb, name),
        tables.data,
      );
      const importNotes = [
        ...(outcome.missingKeys.length > 0
          ? [translate('usb.missingKeys', { count: outcome.missingKeys.length })]
          : []),
        ...outcome.notes,
      ];
      setValues({
        ...replaceImportedValues(useCalcStore.getState().values, outcome.storeValues),
        ...importRecordValues(importNotes),
      });
      setNotes(importNotes);
      setStep('done');
      setMessage(translate('usb.importDone', { count: outcome.count }));
    } catch (error) {
      setStep('connected');
      setMessage(translate('usb.failed', { error: String(error) }));
    } finally {
      await disconnect(adb);
    }
  };

  // 분석용 원본 데이터: 저장 파일을 읽어 계산에 쓰는 키만 JSON 하나로 내려받는다 (입력 칸은 바꾸지 않고, 연결도 그대로 둔다)
  const onRawExport = async () => {
    if (!adb) return;
    setStep('exporting');
    try {
      const names = files.map((file) => file.name);
      const parsed: Partial<Record<SaveFileKind, Record<string, unknown>>> = {};
      for (const kind of SAVE_FILE_KINDS) {
        const name = saveFileFor(names, kind);
        if (!name) continue;
        parsed[kind] = JSON.parse(new TextDecoder().decode(await readSaveFile(adb, name))) as Record<string, unknown>;
      }
      const now = new Date();
      downloadRawExport(rawExportOf(parsed, now), rawExportFileName(now));
      setMessage(translate('usb.rawExport.done'));
    } catch (error) {
      setMessage(translate('usb.failed', { error: String(error) }));
    } finally {
      setStep('connected');
    }
  };

  if (availability !== 'available') {
    return <Text size="sm">{translate(`usb.hint.${availability}`)}</Text>;
  }

  return (
    <Stack gap="sm">
      <List type="ordered" size="sm" spacing={4}>
        {USB_STEP_NUMBERS.map((number) => (
          <List.Item key={number}>{translate(`usb.steps.${number}`)}</List.Item>
        ))}
      </List>
      <Group>
        <Button onClick={onConnect} loading={step === 'connecting'} disabled={step !== 'idle' && step !== 'done'}>
          {translate('usb.connect')}
        </Button>
        <Button
          onClick={onImport}
          loading={step === 'importing'}
          disabled={step !== 'connected' || missingKinds.length > 0 || tables.status !== 'ready'}
        >
          {translate('usb.import')}
        </Button>
      </Group>
      {/* 분석용 원본 데이터 내려받기: 채우기 (입력 칸) 와 다른 기능이라 따로 둔다 */}
      <Group>
        <Button
          variant="default"
          onClick={onRawExport}
          loading={step === 'exporting'}
          disabled={step !== 'connected' || missingKinds.length > 0}
        >
          {translate('usb.rawExport.button')}
        </Button>
        <Button
          variant="subtle"
          component="a"
          href={CONSTS.usb.RAW_EXPORT.REPORT_FORM_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {translate('usb.rawExport.report')}
        </Button>
      </Group>
      <Text size="xs" style={{ whiteSpace: 'pre-line' }}>
        {translate('usb.rawExport.help')}
      </Text>
      {step === 'connected' && <Text size="sm">{translate('usb.overwriteWarning')}</Text>}
      {step === 'connected' && missingKinds.length > 0 && (
        <Text c="red" size="sm">
          {translate('usb.missingFile', { count: missingKinds.length })}
        </Text>
      )}
      {message && (
        <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
          {message}
        </Text>
      )}
      <SaveImportNotes notes={notes} />
      <Text size="xs">{translate('usb.privacy')}</Text>
      <Text size="xs">{translate('usb.troubleshoot')}</Text>
    </Stack>
  );
}

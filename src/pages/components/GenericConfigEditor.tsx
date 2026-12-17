import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Card, Empty, Input, InputNumber, Select, Space, Switch, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { AutoComplete } from 'antd';
import type { ComponentSchemaV2, SchemaFieldV2 } from '../../types';
import { lineDiff } from './lineDiff';

type ConfigValues = Record<string, unknown>;

interface GenericConfigEditorProps {
  schema: ComponentSchemaV2;
  value: ConfigValues;
  onChange: (value: ConfigValues) => void;
  busy?: boolean;
  preview?: string;
  // 当前目标机上的生成配置（state.configText），用于渲染预览 diff。
  currentText?: string;
  // 多版本组件（node/jdk）的版本候选：version/defaultVersion 字段渲染为可手输的下拉。
  versionOptions?: string[];
  onSave: () => void;
  onRender: () => void;
  onConfigure: () => void;
}

// visibleWhen 仅影响显示；隐藏字段若已有值仍会随文档提交，由后端校验。
function isVisible(field: SchemaFieldV2, values: ConfigValues): boolean {
  const condition = field.visibleWhen;
  if (!condition) return true;
  const raw = values[condition.field];
  if (condition.equals !== undefined) {
    return raw === condition.equals || String(raw) === String(condition.equals);
  }
  if (condition.in !== undefined) {
    return (condition.in as unknown[]).some(
      (candidate) => raw === candidate || String(raw) === String(candidate)
    );
  }
  return Boolean(raw);
}

function parsePorts(value: unknown): number[] {
  const source = Array.isArray(value) ? value.join(',') : value == null ? '' : String(value);
  return source
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((num) => Number.isFinite(num) && num > 0);
}

function toKeyValueText(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  return Object.entries(value as Record<string, unknown>)
    .map(([key, entry]) => `${key}=${String(entry)}`)
    .join('\n');
}

function parseKeyValueText(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const split = trimmed.indexOf('=');
    if (split > 0) result[trimmed.slice(0, split).trim()] = trimmed.slice(split + 1).trim();
  }
  return result;
}

// ports / keyvalue 需要保留中间输入态（如 "80," 或无等号行），内部持有原文避免被打断。
function PortsInput({ value, onChange }: { value: unknown; onChange: (next: number[]) => void }) {
  const [text, setText] = useState(Array.isArray(value) ? value.join(', ') : '');
  useEffect(() => {
    const current = Array.isArray(value) ? value : [];
    if (JSON.stringify(parsePorts(text)) !== JSON.stringify(current)) {
      setText(current.join(', '));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      value={text}
      placeholder="如 80, 443"
      onChange={(event) => {
        setText(event.target.value);
        onChange(parsePorts(event.target.value));
      }}
    />
  );
}

function KeyValueInput({ value, onChange }: { value: unknown; onChange: (next: Record<string, string>) => void }) {
  const [text, setText] = useState(toKeyValueText(value));
  useEffect(() => {
    if (JSON.stringify(parseKeyValueText(text)) !== JSON.stringify(value ?? {})) {
      setText(toKeyValueText(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input.TextArea
      rows={3}
      value={text}
      placeholder={'一行一个，如\nX-Forwarded-Proto=https'}
      onChange={(event) => {
        setText(event.target.value);
        onChange(parseKeyValueText(event.target.value));
      }}
    />
  );
}

function fieldControl(
  field: SchemaFieldV2,
  fieldValue: unknown,
  update: (next: unknown) => void,
  versionOptions: string[]
): ReactNode {
  switch (field.type) {
    case 'boolean':
      return <Switch checked={Boolean(fieldValue)} onChange={(checked) => update(checked)} />;
    case 'number':
    case 'port':
      return (
        <InputNumber
          style={{ width: '100%' }}
          min={field.type === 'port' ? 1 : undefined}
          max={field.type === 'port' ? 65535 : undefined}
          value={
            typeof fieldValue === 'number'
              ? fieldValue
              : fieldValue != null && fieldValue !== ''
                ? Number(fieldValue)
                : undefined
          }
          onChange={(next) => update(next ?? undefined)}
        />
      );
    case 'ports':
      return <PortsInput value={fieldValue} onChange={update} />;
    case 'select':
      return (
        <Select
          allowClear
          style={{ width: '100%' }}
          value={fieldValue == null ? undefined : String(fieldValue)}
          placeholder={`请选择${field.label ?? field.key}`}
          options={(field.options ?? []).map((option) => ({ value: option.value, label: option.label }))}
          onChange={(next) => update(next)}
        />
      );
    case 'keyvalue':
      return <KeyValueInput value={fieldValue} onChange={update} />;
    case 'textarea':
      return (
        <Input.TextArea
          rows={4}
          value={fieldValue == null ? '' : String(fieldValue)}
          onChange={(event) => update(event.target.value)}
        />
      );
    default:
      if ((field.key === 'version' || field.key === 'defaultVersion') && versionOptions.length > 0) {
        return (
          <AutoComplete
            style={{ width: '100%' }}
            value={fieldValue == null ? '' : String(fieldValue)}
            options={versionOptions.map((option) => ({ value: option }))}
            filterOption={(input, option) => (option?.value ?? '').includes(input)}
            placeholder="从已装/可用版本选择，或直接输入"
            onChange={(next) => update(next)}
          />
        );
      }
      return (
        <Input
          value={fieldValue == null ? '' : String(fieldValue)}
          onChange={(event) => update(event.target.value)}
        />
      );
  }
}

function itemDefaults(item?: SchemaFieldV2): ConfigValues {
  const result: ConfigValues = {};
  for (const sub of item?.fields ?? []) {
    if (sub.default !== undefined) result[sub.key] = sub.default;
  }
  return result;
}

function renderField(
  field: SchemaFieldV2,
  values: ConfigValues,
  onValuesChange: (next: ConfigValues) => void,
  versionOptions: string[]
): ReactNode {
  if (!isVisible(field, values)) return null;
  const update = (next: unknown) => onValuesChange({ ...values, [field.key]: next });

  if (field.type === 'list' && (field.item?.fields?.length ?? 0) > 0) {
    const items = Array.isArray(values[field.key]) ? (values[field.key] as ConfigValues[]) : [];
    const itemFields = field.item?.fields ?? [];
    return (
      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Typography.Text strong>
            {field.label ?? field.key}
            {field.required ? ' *' : ''}
          </Typography.Text>
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => update([...items, itemDefaults(field.item)])}
          >
            添加
          </Button>
        </Space>
        {items.map((item, index) => (
          <Card
            key={index}
            size="small"
            title={`条目 ${index + 1}`}
            extra={
              <Button
                type="text"
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={() => update(items.filter((_, current) => current !== index))}
              />
            }
          >
            <Space orientation="vertical" size={10} style={{ width: '100%' }}>
              {itemFields.map((sub) => (
                <div key={sub.key}>
                  {renderField(sub, item, (next) =>
                    update(items.map((entry, current) => (current === index ? { ...entry, ...next } : entry))), versionOptions)
                  }
                </div>
              ))}
            </Space>
          </Card>
        ))}
        {field.help ? (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{field.help}</Typography.Text>
        ) : null}
      </Space>
    );
  }

  if (field.type === 'struct' && (field.fields?.length ?? 0) > 0) {
    return (
      <Card size="small" title={`${field.label ?? field.key}${field.required ? ' *' : ''}`}>
        <Space orientation="vertical" size={10} style={{ width: '100%' }}>
          {field.fields!.map((sub) => (
            <div key={sub.key}>{renderField(sub, values, onValuesChange, versionOptions)}</div>
          ))}
        </Space>
        {field.help ? (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{field.help}</Typography.Text>
        ) : null}
      </Card>
    );
  }

  return (
    <Space orientation="vertical" size={4} style={{ width: '100%' }}>
      <Typography.Text strong>
        {field.label ?? field.key}
        {field.required ? ' *' : ''}
      </Typography.Text>
      {fieldControl(field, values[field.key], update, versionOptions)}
      {field.help ? (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{field.help}</Typography.Text>
      ) : null}
    </Space>
  );
}

export function GenericConfigEditor({
  schema,
  value,
  onChange,
  busy,
  preview,
  currentText,
  versionOptions,
  onSave,
  onRender,
  onConfigure
}: GenericConfigEditorProps) {
  const visibleFields = schema.fields.filter((field) => isVisible(field, value));
  if (visibleFields.length === 0 && !preview) {
    return <Empty description="该组件没有可配置参数" image={Empty.PRESENTED_IMAGE_SIMPLE} />;
  }
  return (
    <Space orientation="vertical" size={12} style={{ width: '100%' }}>
      <Card size="small" title={schema.groups[0]?.label ?? '配置参数'}>
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          {visibleFields.map((field) => (
            <div key={field.key}>{renderField(field, value, onChange, versionOptions ?? [])}</div>
          ))}
        </Space>
      </Card>
      <Space wrap>
        <Button disabled={busy} onClick={onSave}>仅保存配置</Button>
        <Button disabled={busy} onClick={onRender}>预览渲染</Button>
        <Button type="primary" disabled={busy} onClick={onConfigure}>应用配置</Button>
      </Space>
      {preview !== undefined ? (
        <Space orientation="vertical" size={4} style={{ width: '100%' }}>
          {currentText !== undefined ? (() => {
            const diff = lineDiff(currentText, preview ?? '');
            return (
              <>
                <Typography.Text strong>当前新增 / 变更行</Typography.Text>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    maxHeight: 180,
                    overflow: 'auto',
                    background: '#f6ffed',
                    border: '1px solid #b7eb8f',
                    borderRadius: 4,
                    fontSize: 12,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all'
                  }}
                >
                  {diff.added.join('\n') || '（无）'}
                </pre>
                <Typography.Text strong>当前配置中将被替换的行</Typography.Text>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    maxHeight: 180,
                    overflow: 'auto',
                    background: '#fff2f0',
                    border: '1px solid #ffccc7',
                    borderRadius: 4,
                    fontSize: 12,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all'
                  }}
                >
                  {diff.removed.join('\n') || '（无）'}
                </pre>
              </>
            );
          })() : null}
          <Typography.Text strong>渲染预览（未落盘）</Typography.Text>
          <pre
            style={{
              margin: 0,
              padding: 8,
              maxHeight: 260,
              overflow: 'auto',
              background: '#fafafa',
              border: '1px solid #f0f0f0',
              borderRadius: 4,
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all'
            }}
          >
            {preview || '（空）'}
          </pre>
        </Space>
      ) : null}
    </Space>
  );
}

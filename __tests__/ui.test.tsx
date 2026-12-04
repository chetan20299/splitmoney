import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';

jest.mock('expo-constants', () => ({ expoConfig: { version: '1.0.0' } }));
jest.mock('../src/db/repo', () => ({ getSetting: () => null, setSetting: () => {}, UserError: class extends Error {} }));

import { Money, Badge, AmountInput, Button } from '../src/ui/kit';
import { reportHtml } from '../src/services/pdf';

describe('design system components', () => {
  test('Money colours and formats', async () => {
    await render(<Money v={-150000} currency="INR" />);
    expect(screen.getByText('−₹1,500')).toBeTruthy();
  });

  test('Badge labels', async () => {
    await render(<Badge status="pending" />);
    expect(screen.getByText('Pending')).toBeTruthy();
  });

  test('AmountInput parses to paise and flags bad input', async () => {
    const onChange = jest.fn();
    await render(<AmountInput value={null} onChange={onChange} currency="INR" />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '12.5');
    expect(onChange).toHaveBeenLastCalledWith(1250);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '1.234');
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByText(/valid amount/)).toBeTruthy();
  });

  test('disabled Button does not fire', async () => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByText('Save'));
    expect(onPress).not.toHaveBeenCalled();
  });
});

test('PDF html escapes user text', () => {
  const html = reportHtml('<script>x</script>', 'sub', [{ kind: 'table', heading: 'T', cols: [{ h: 'A' }], rows: [['<img onerror=1>']] }]);
  expect(html).not.toContain('<script>x</script>');
  expect(html).toContain('&lt;img onerror=1&gt;');
  expect(html).toContain('thead');
});

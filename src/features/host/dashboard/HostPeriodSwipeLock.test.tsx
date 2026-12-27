/** @jest-environment jsdom */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HostPeriodSwipeLock } from './HostPeriodSwipeLock';

describe('Host period swipe lock', () => {
  test('does not lock on an ordinary tap', () => {
    const onChange = jest.fn();
    render(
      <HostPeriodSwipeLock
        isLocked={false}
        isLoaded
        isPending={false}
        onChange={onChange}
      />,
    );

    const slider = screen.getByRole('slider', { name: '締め状態' });
    expect(slider).toHaveAttribute('aria-valuetext', '未締め');
    expect(screen.getByText('左へスワイプして締める')).toBeInTheDocument();
    fireEvent.click(slider);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('keyboard operations lock leftward and unlock rightward', async () => {
    const onChange = jest.fn();
    const { rerender } = render(
      <HostPeriodSwipeLock
        isLocked={false}
        isLoaded
        isPending={false}
        onChange={onChange}
      />,
    );
    const user = userEvent.setup();
    screen.getByRole('slider').focus();
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenCalledWith('lock');

    rerender(
      <HostPeriodSwipeLock
        isLocked
        isLoaded
        isPending={false}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('slider')).toHaveAttribute(
      'aria-valuetext',
      '締め済み',
    );
    expect(screen.getByText('右へスワイプして解除')).toBeInTheDocument();
    screen.getByRole('slider').focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('unlock');
  });

  test('prevents requests during loading, saving and refresh', () => {
    const onChange = jest.fn();
    const { rerender } = render(
      <HostPeriodSwipeLock
        isLocked={false}
        isLoaded={false}
        isPending={false}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('slider')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' });

    rerender(
      <HostPeriodSwipeLock
        isLocked={false}
        isLoaded
        isPending
        onChange={onChange}
      />,
    );
    expect(screen.getByText('締め中')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' });

    rerender(
      <HostPeriodSwipeLock
        isLocked
        isLoaded
        isPending
        isRefreshing
        onChange={onChange}
      />,
    );
    expect(screen.getByText('更新中')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toHaveAttribute('aria-disabled', 'true');

    rerender(
      <HostPeriodSwipeLock isLocked isLoaded isPending onChange={onChange} />,
    );
    expect(screen.getByText('解除中')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});

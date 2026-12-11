// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {TicketResale} from "../TicketResale.sol";

/// @notice TEST-ONLY malicious contract. It owns a ticket, earns a resale credit,
///         and then tries to call withdraw() again from inside its receive()
///         function to drain more ETH than it was credited.
contract ReentrancyAttacker {
    TicketResale public immutable victim;
    uint256 public reentryAttempts;
    bool public reentrySucceeded;

    constructor(TicketResale _target) {
        victim = _target;
    }

    function buyTicket(uint256 ticketId) external payable {
        victim.buyTicket{value: msg.value}(ticketId);
    }

    function listForResale(uint256 ticketId, uint256 price) external {
        victim.listForResale(ticketId, price);
    }

    function attackWithdraw() external {
        victim.withdraw();
    }

    /// Called when TicketResale sends ETH. Tries to re-enter withdraw().
    /// A low-level call is used so a blocked re-entry is recorded instead of
    /// bubbling up, which lets the test inspect what happened.
    receive() external payable {
        if (reentryAttempts == 0) {
            reentryAttempts++;
            (bool ok, ) = address(victim).call(
                abi.encodeWithSelector(TicketResale.withdraw.selector)
            );
            reentrySucceeded = ok;
        }
    }
}

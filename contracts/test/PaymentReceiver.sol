// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @dev Test-only receiver: can reject payment or attempt a callback.
contract PaymentReceiver {
    bool public rejectPayment;
    bool public bubbleFailure;
    address public callbackTarget;
    bytes public callbackData;
    bool public callbackSucceeded;
    uint256 public receiveCount;

    function configure(bool reject_, address target_, bytes calldata data_, bool bubble_) external {
        rejectPayment = reject_;
        callbackTarget = target_;
        callbackData = data_;
        bubbleFailure = bubble_;
    }

    function execute(address target, bytes calldata data) external payable {
        (bool ok, bytes memory reason) = target.call{value: msg.value}(data);
        if (!ok) assembly ("memory-safe") { revert(add(reason, 32), mload(reason)) }
    }

    receive() external payable {
        require(!rejectPayment, "ReceiverRejected");
        receiveCount++;
        if (callbackTarget != address(0)) {
            (bool ok,) = callbackTarget.call(callbackData);
            callbackSucceeded = ok;
            require(ok || !bubbleFailure, "CallbackRejected");
        }
    }
}

/// @dev Deliberately forces ETH into a contract in the same creation transaction.
contract ForceEther {
    constructor(address payable recipient) payable {
        selfdestruct(recipient);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Local course prototype: capped funding with immutable payout rules.
contract Crowdfunding is ReentrancyGuard {
    error InvalidCreator();
    error InvalidGoal();
    error InvalidFundingDeadline();
    error InvalidStageDeadlines();
    error WrongState();
    error Unauthorized();
    error WrongMode();
    error TooEarly();
    error WindowClosed();
    error ZeroContribution();
    error GoalExceeded();
    error AlreadyClaimed();
    error NoContribution();
    error TransferFailed();
    error StartupNotClaimed();
    error InvalidProgress();
    error AlreadySubmitted();
    error NoProgress();
    error AlreadyVoted();

    enum Mode { Single, Staged }
    enum State { Funding, Reviewing, PayoutReady, Refundable, Completed }

    address public immutable creator;
    uint256 public immutable goal;
    uint256 public immutable fundingDeadline;
    uint256 public immutable submissionDeadline;
    uint256 public immutable reviewDeadline;
    Mode public immutable mode;
    State public state = State.Funding;
    uint256 public raised;
    uint256 public paidOut;
    uint256 public refundPool;
    uint256 public totalRefunded;
    uint256 public refundClaimCount;
    mapping(address => uint256) public contributions;
    mapping(address => bool) public hasRefunded;
    bool public startupClaimed;
    string public progressRef;
    uint256 public yesWeight;
    uint256 public noWeight;
    mapping(address => bool) public hasVoted;

    event Contributed(address indexed supporter, uint256 amount);
    event FundingFinalized(State state, uint256 raised);
    event FinalWithdrawn(address indexed creator, uint256 amount);
    event RefundClaimed(address indexed supporter, uint256 amount);
    event StartupWithdrawn(address indexed creator, uint256 amount);
    event ProgressSubmitted(string progressRef);
    event Voted(address indexed supporter, bool support, uint256 weight);
    event ReviewFinalized(bool approved, uint256 refundableAmount);

    constructor(
        address creator_, uint256 goal_, uint256 fundingDeadline_,
        uint256 submissionDeadline_, uint256 reviewDeadline_, Mode mode_
    ) {
        if (creator_ == address(0)) revert InvalidCreator();
        if (goal_ == 0) revert InvalidGoal();
        if (fundingDeadline_ <= block.timestamp) revert InvalidFundingDeadline();
        if (mode_ == Mode.Single) {
            if (submissionDeadline_ != 0 || reviewDeadline_ != 0) revert InvalidStageDeadlines();
        } else {
            if (submissionDeadline_ <= fundingDeadline_ || reviewDeadline_ <= submissionDeadline_) {
                revert InvalidStageDeadlines();
            }
        }
        creator = creator_;
        goal = goal_;
        fundingDeadline = fundingDeadline_;
        submissionDeadline = submissionDeadline_;
        reviewDeadline = reviewDeadline_;
        mode = mode_;
    }

    function contribute() external payable nonReentrant {
        if (state != State.Funding) revert WrongState();
        if (block.timestamp >= fundingDeadline) revert WindowClosed();
        if (msg.sender == creator) revert Unauthorized();
        if (msg.value == 0) revert ZeroContribution();
        if (msg.value > goal - raised) revert GoalExceeded();
        contributions[msg.sender] += msg.value;
        raised += msg.value;
        emit Contributed(msg.sender, msg.value);
    }

    function finalizeFunding() external nonReentrant {
        if (state != State.Funding) revert WrongState();
        if (block.timestamp < fundingDeadline) revert TooEarly();
        if (raised < goal) {
            state = State.Refundable;
            refundPool = raised;
        } else {
            state = mode == Mode.Single ? State.PayoutReady : State.Reviewing;
        }
        emit FundingFinalized(state, raised);
    }

    function withdrawFinal() external nonReentrant {
        if (msg.sender != creator) revert Unauthorized();
        if (state != State.PayoutReady) revert WrongState();
        uint256 amount = raised - paidOut;
        paidOut = raised;
        state = State.Completed;
        _pay(msg.sender, amount);
        emit FinalWithdrawn(msg.sender, amount);
    }

    function withdrawStartup() external nonReentrant {
        _requireReviewing();
        if (msg.sender != creator) revert Unauthorized();
        if (block.timestamp >= submissionDeadline) revert WindowClosed();
        if (startupClaimed) revert AlreadyClaimed();
        uint256 amount = Math.mulDiv(raised, 30, 100);
        startupClaimed = true;
        paidOut = amount;
        _pay(msg.sender, amount);
        emit StartupWithdrawn(msg.sender, amount);
    }

    function submitProgress(string calldata reference_) external nonReentrant {
        _requireReviewing();
        if (msg.sender != creator) revert Unauthorized();
        if (block.timestamp >= submissionDeadline) revert WindowClosed();
        if (!startupClaimed) revert StartupNotClaimed();
        if (bytes(progressRef).length != 0) revert AlreadySubmitted();
        if (bytes(reference_).length == 0 || bytes(reference_).length > 512) revert InvalidProgress();
        progressRef = reference_;
        emit ProgressSubmitted(reference_);
    }

    function vote(bool support) external nonReentrant {
        _requireReviewing();
        if (block.timestamp >= reviewDeadline) revert WindowClosed();
        if (bytes(progressRef).length == 0) revert NoProgress();
        uint256 weight = contributions[msg.sender];
        if (weight == 0) revert NoContribution();
        if (hasVoted[msg.sender]) revert AlreadyVoted();
        hasVoted[msg.sender] = true;
        if (support) yesWeight += weight;
        else noWeight += weight;
        emit Voted(msg.sender, support, weight);
    }

    function finalizeReview() external nonReentrant {
        _requireReviewing();
        if (block.timestamp < reviewDeadline) revert TooEarly();
        bool approved = bytes(progressRef).length != 0 && yesWeight > raised / 2;
        if (approved) {
            state = State.PayoutReady;
        } else {
            state = State.Refundable;
            refundPool = raised - paidOut;
        }
        emit ReviewFinalized(approved, refundPool);
    }

    function _requireReviewing() private view {
        if (mode != Mode.Staged) revert WrongMode();
        if (state != State.Reviewing) revert WrongState();
    }

    function quoteRefund(address account) public view returns (uint256) {
        if (state != State.Refundable || raised == 0 || hasRefunded[account]) return 0;
        return Math.mulDiv(contributions[account], refundPool, raised);
    }

    function claimRefund() external nonReentrant {
        if (state != State.Refundable) revert WrongState();
        if (contributions[msg.sender] == 0) revert NoContribution();
        if (hasRefunded[msg.sender]) revert AlreadyClaimed();
        uint256 amount = quoteRefund(msg.sender);
        hasRefunded[msg.sender] = true;
        totalRefunded += amount;
        refundClaimCount++;
        _pay(msg.sender, amount);
        emit RefundClaimed(msg.sender, amount);
    }

    function _pay(address recipient, uint256 amount) private {
        if (amount == 0) return;
        (bool success,) = recipient.call{value: amount}("");
        if (!success) revert TransferFailed();
    }
}

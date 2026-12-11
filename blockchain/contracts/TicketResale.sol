// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

/// @title TicketResale
/// @notice Proof-of-concept ticket sale and capped resale for ONE fictional event.
/// @dev All prices are integers in wei. Ticket IDs start at 1 (ID 0 never exists).
///      Ownership is tracked inside this contract; there is no free transfer
///      function, so tickets can only change hands through buyTicket / buyResaleTicket.
contract TicketResale {
    // ------------------------------------------------------------------
    // Data
    // ------------------------------------------------------------------

    struct Ticket {
        uint256 id;
        uint256 originalPrice; // wei
        address owner;         // organizer until first sale, then the buyer
        bool isSold;           // true once the original sale has happened
        bool isListed;         // true while offered for resale
        uint256 resalePrice;   // wei, 0 when not listed
    }

    /// Resale cap: resale price <= originalPrice * 120 / 100
    uint256 public constant MAX_RESALE_PERCENT = 120;

    address public immutable organizer;
    string public eventName;
    uint256 public immutable maxTickets;
    uint256 public ticketCount; // number of tickets created so far

    mapping(uint256 => Ticket) private tickets;

    /// ETH each address has earned and can withdraw (pull-payment pattern).
    mapping(address => uint256) public pendingWithdrawals;

    /// Simple reentrancy lock.
    bool private locked;

    // ------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------

    event TicketCreated(uint256 indexed ticketId, uint256 originalPrice);
    event TicketPurchased(uint256 indexed ticketId, address indexed buyer, uint256 price);
    event TicketListed(uint256 indexed ticketId, address indexed seller, uint256 resalePrice);
    event ListingCancelled(uint256 indexed ticketId, address indexed seller);
    event TicketResold(
        uint256 indexed ticketId,
        address indexed seller,
        address indexed buyer,
        uint256 price
    );
    event Withdrawal(address indexed account, uint256 amount);

    // ------------------------------------------------------------------
    // Modifiers
    // ------------------------------------------------------------------

    modifier onlyOrganizer() {
        require(msg.sender == organizer, "Only organizer");
        _;
    }

    modifier ticketExists(uint256 ticketId) {
        require(ticketId >= 1 && ticketId <= ticketCount, "Ticket does not exist");
        _;
    }

    modifier onlyTicketOwner(uint256 ticketId) {
        require(tickets[ticketId].owner == msg.sender, "Not ticket owner");
        _;
    }

    modifier nonReentrant() {
        require(!locked, "Reentrant call");
        locked = true;
        _;
        locked = false;
    }

    // ------------------------------------------------------------------
    // Constructor
    // ------------------------------------------------------------------

    /// @param _eventName  Name of the fictional event
    /// @param _maxTickets Maximum number of tickets that can ever be created
    constructor(string memory _eventName, uint256 _maxTickets) {
        require(_maxTickets > 0, "Max tickets must be > 0");
        organizer = msg.sender;
        eventName = _eventName;
        maxTickets = _maxTickets;
    }

    // ------------------------------------------------------------------
    // Organizer: create tickets
    // ------------------------------------------------------------------

    /// @notice Create one new ticket with the given price (in wei).
    function createTicket(uint256 originalPrice) external onlyOrganizer {
        require(ticketCount < maxTickets, "All tickets created");
        require(originalPrice > 0, "Price must be > 0");

        ticketCount++;
        uint256 newId = ticketCount;

        tickets[newId] = Ticket({
            id: newId,
            originalPrice: originalPrice,
            owner: organizer,
            isSold: false,
            isListed: false,
            resalePrice: 0
        });

        emit TicketCreated(newId, originalPrice);
    }

    // ------------------------------------------------------------------
    // Original (primary) sale
    // ------------------------------------------------------------------

    /// @notice Buy an unsold ticket from the organizer. Send exactly the original price.
    function buyTicket(uint256 ticketId) external payable ticketExists(ticketId) {
        Ticket storage t = tickets[ticketId];

        require(!t.isSold, "Ticket already sold");
        require(msg.sender != organizer, "Organizer cannot buy");
        require(msg.value == t.originalPrice, "Incorrect payment");

        // Effects
        t.owner = msg.sender;
        t.isSold = true;
        pendingWithdrawals[organizer] += msg.value;

        emit TicketPurchased(ticketId, msg.sender, msg.value);
    }

    // ------------------------------------------------------------------
    // Resale (secondary market)
    // ------------------------------------------------------------------

    /// @notice List your ticket for resale, or update the price of an existing listing.
    function listForResale(uint256 ticketId, uint256 price)
        external
        ticketExists(ticketId)
        onlyTicketOwner(ticketId)
    {
        Ticket storage t = tickets[ticketId];

        require(t.isSold, "Ticket not purchased yet");
        require(price > 0, "Price must be > 0");
        require(price <= maxResalePrice(ticketId), "Price above 120% cap");

        t.isListed = true;
        t.resalePrice = price;

        emit TicketListed(ticketId, msg.sender, price);
    }

    /// @notice Remove your ticket from the resale market.
    function cancelListing(uint256 ticketId)
        external
        ticketExists(ticketId)
        onlyTicketOwner(ticketId)
    {
        Ticket storage t = tickets[ticketId];
        require(t.isListed, "Ticket not listed");

        t.isListed = false;
        t.resalePrice = 0;

        emit ListingCancelled(ticketId, msg.sender);
    }

    /// @notice Buy a ticket that is listed for resale. Send exactly the resale price.
    /// @dev Because the payment must equal the CURRENT price, a buyer can never
    ///      pay a different price than the one stored on-chain at execution time.
    function buyResaleTicket(uint256 ticketId) external payable ticketExists(ticketId) {
        Ticket storage t = tickets[ticketId];

        require(t.isListed, "Ticket not listed");
        require(msg.sender != t.owner, "Already the owner");
        require(msg.value == t.resalePrice, "Incorrect payment");

        address seller = t.owner;

        // Effects: transfer ownership and clear the listing so it cannot be reused
        t.owner = msg.sender;
        t.isListed = false;
        t.resalePrice = 0;
        pendingWithdrawals[seller] += msg.value;

        emit TicketResold(ticketId, seller, msg.sender, msg.value);
    }

    // ------------------------------------------------------------------
    // Withdraw credited ETH
    // ------------------------------------------------------------------

    /// @notice Withdraw all ETH credited to you (organizer revenue or resale proceeds).
    /// @dev Checks-Effects-Interactions + nonReentrant lock.
    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        require(amount > 0, "Nothing to withdraw");

        // Effect before interaction: zero the balance first
        pendingWithdrawals[msg.sender] = 0;

        // Interaction
        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Transfer failed");

        emit Withdrawal(msg.sender, amount);
    }

    // ------------------------------------------------------------------
    // Read functions for the frontend
    // ------------------------------------------------------------------

    /// @notice Return all stored data for one ticket.
    function getTicket(uint256 ticketId)
        external
        view
        ticketExists(ticketId)
        returns (Ticket memory)
    {
        return tickets[ticketId];
    }

    /// @notice Return every ticket created so far (fine for a small event).
    function getAllTickets() external view returns (Ticket[] memory) {
        Ticket[] memory all = new Ticket[](ticketCount);
        for (uint256 i = 0; i < ticketCount; i++) {
            all[i] = tickets[i + 1];
        }
        return all;
    }

    /// @notice Highest allowed resale price for a ticket, in wei (120% of original).
    function maxResalePrice(uint256 ticketId)
        public
        view
        ticketExists(ticketId)
        returns (uint256)
    {
        return (tickets[ticketId].originalPrice * MAX_RESALE_PERCENT) / 100;
    }

    /// @notice How many tickets can still be created by the organizer.
    function remainingTicketsToCreate() external view returns (uint256) {
        return maxTickets - ticketCount;
    }
}

// Moore state machine: GREEN -> YELLOW -> RED -> GREEN, moving on when `go` is 1.
module traffic_light (
    input            clk,
    input            rst,
    input            go,
    output reg [2:0] light   // {red, yellow, green}
);
    localparam GREEN = 2'd0, YELLOW = 2'd1, RED = 2'd2;
    reg [1:0] state, next;

    always @(posedge clk) begin
        if (rst) state <= GREEN;
        else     state <= next;
    end

    always @(*) begin
        next = state;
        case (state)
            GREEN:  if (go) next = YELLOW;
            YELLOW: next = RED;
            RED:    if (go) next = GREEN;
            default: next = GREEN;
        endcase
    end

    always @(*) begin
        case (state)
            GREEN:   light = 3'b001;
            YELLOW:  light = 3'b010;
            default: light = 3'b100;
        endcase
    end
endmodule

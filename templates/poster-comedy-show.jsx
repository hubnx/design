<Frame name="Comedy show poster" w={1056} h={1632} flex="col" p={48} bg="#FFDA42">
  <Frame name="Show and ticket ⇄" flex="col" w="fill" h="fill" gap={32}>
    <Frame name="Billing" flex="col" w="fill" h="hug" justify="center" gap={8}>
      <Text name="Show" w="fill" textAlign="center" font="Bebas Neue" size={208} lineHeight="100%" color="#30102C">LAUGH TRACK</Text>
      <Text name="Headliner" w="fill" textAlign="center" font="Montserrat" weight={800} size={49} color="#30102C">Stand-up with Nell Cruz</Text>
    </Frame>
    <Ellipse name="Comedian photo?" w="fill" h="fill" fills={[radialGradient([['#FFE1A9', 0], ['#FF947C', 0.54], ['#EE4381', 1]])]} />
    <Frame name="Ticket" flex="row" items="center" w="fill" h="hug" rounded={36} bg="#30102C">
      <Frame name="Performance" flex="col" w="fill" h="hug" p={40} gap={8} justify="center">
        <Text name="Showtime" w="fill" font="Bebas Neue" size={76} lineHeight="100%" color="#FFDA42">Fri, Feb 12 · 8 pm</Text>
        <Text name="Club" w="fill" font="Montserrat" weight={800} size={36} color="#FFF7DC">The Side Room</Text>
        <Text name="Address" w="fill" font="Montserrat" weight={500} size={28} color="#FFF7DC">16 Oak St, Durham</Text>
      </Frame>
      <Frame name="Stub" flex="col" w="hug" h="fill" px={36} items="center" justify="center" rounded={36} bg="#FF91AF">
        <Text name="Price" font="Bebas Neue" size={108} lineHeight="100%" color="#30102C">$15</Text>
        <Text name="Entry" font="Montserrat" weight={800} size={24} color="#30102C">AT THE DOOR</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
